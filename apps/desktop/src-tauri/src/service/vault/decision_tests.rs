//! 使用临时回环 HTTP 服务检验协议，不依赖安装 Ollama 或个人资料。
use super::*;
use tokio::{
    io::{AsyncReadExt, AsyncWriteExt},
    net::TcpListener,
};

async fn mock(
    replies: Vec<(&'static str, u16, Value)>,
) -> (Client, tokio::task::JoinHandle<Vec<Value>>) {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let mut client = Client::local().unwrap();
    client.endpoint = format!("http://{}", listener.local_addr().unwrap());
    let task = tokio::spawn(async move {
        let mut bodies = Vec::new();
        for (route, status, response) in replies {
            let (mut socket, _) = listener.accept().await.unwrap();
            let mut bytes = Vec::new();
            let (header_len, content_len) = loop {
                let mut buf = [0; 4096];
                let n = socket.read(&mut buf).await.unwrap();
                assert_ne!(n, 0);
                bytes.extend_from_slice(&buf[..n]);
                if let Some(end) = bytes.windows(4).position(|s| s == b"\r\n\r\n") {
                    let header = String::from_utf8_lossy(&bytes[..end]);
                    assert_eq!(
                        header.lines().next().unwrap().split_whitespace().nth(1),
                        Some(route)
                    );
                    let length = header
                        .lines()
                        .find_map(|line| {
                            let (key, value) = line.split_once(':')?;
                            if key.eq_ignore_ascii_case("content-length") {
                                value.trim().parse::<usize>().ok()
                            } else {
                                None
                            }
                        })
                        .unwrap_or(0);
                    break (end + 4, length);
                }
            };
            while bytes.len() < header_len + content_len {
                let mut buf = [0; 4096];
                let n = socket.read(&mut buf).await.unwrap();
                assert_ne!(n, 0);
                bytes.extend_from_slice(&buf[..n]);
            }
            bodies.push(if content_len == 0 {
                Value::Null
            } else {
                serde_json::from_slice(&bytes[header_len..header_len + content_len]).unwrap()
            });
            let body = response.to_string();
            let header = format!("HTTP/1.1 {status} Test\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n", body.len());
            socket.write_all(header.as_bytes()).await.unwrap();
            let _ = socket.write_all(body.as_bytes()).await;
        }
        bodies
    });
    (client, task)
}

fn sample(id: &str) -> Candidate<'_> {
    Candidate {
        id,
        title: "Sample",
        passage: "Alice joined project One.",
    }
}

#[test]
fn batches_preserve_all_candidates_and_state_within_limits() {
    let ids: Vec<_> = (0..64).map(|n| format!("c{n}")).collect();
    let candidates: Vec<_> = ids.iter().map(|id| sample(id)).collect();
    let batches = build_batches("question and prior evidence", &candidates).unwrap();
    assert!(batches.len() > 1);
    let mut seen = std::collections::HashSet::new();
    for batch in batches {
        assert!(serde_json::to_vec(&batch).unwrap().len() <= MAX_REQUEST_BYTES);
        assert_eq!(batch["state"], "question and prior evidence");
        for (id, question) in batch["questions"].as_object().unwrap() {
            assert!(seen.insert(id.clone()));
            assert_eq!(
                question["instructions"]["candidate_passage"],
                "Alice joined project One."
            );
        }
    }
    assert_eq!(seen.len(), 64);
}

#[test]
fn invalid_input_is_rejected_before_any_partial_scoring() {
    assert!(build_batches("q", &[]).is_err());
    assert!(build_batches("q", &[sample("a"), sample("a")]).is_err());
    assert!(build_batches("q", &[sample("../a")]).is_err());
    assert!(build_batches(&"x".repeat(MAX_REQUEST_BYTES), &[sample("a")]).is_err());
    let ids: Vec<_> = (0..65).map(|n| format!("c{n}")).collect();
    assert!(build_batches("q", &ids.iter().map(|id| sample(id)).collect::<Vec<_>>()).is_err());
    assert!(build_batches(
        "q",
        &[Candidate {
            id: "a",
            title: "t",
            passage: &"中".repeat(1000)
        }]
    )
    .is_err());
}

#[test]
fn scores_require_exact_ids_types_and_finite_unit_values() {
    let questions = build_batches("q", &[sample("a")]).unwrap().remove(0)["questions"]
        .as_object()
        .unwrap()
        .clone();
    let valid = json!({ "model": MODEL, "answers": { "a": { "type": "noul", "noul": 0.9 } } });
    assert_eq!(parse_scores(&valid, &questions).unwrap()["a"], 0.9);
    for bad in [json!(null), json!("0.9"), json!(-0.1), json!(1.1)] {
        let mut response = valid.clone();
        response["answers"]["a"]["noul"] = bad;
        assert!(parse_scores(&response, &questions).is_err());
    }
    for response in [
        json!({ "model": MODEL, "answers": {} }),
        json!({ "model": MODEL, "answers": { "b": { "type": "noul", "noul": 0.9 } } }),
        json!({ "model": MODEL, "answers": { "a": { "type": "bool", "noul": 0.9 } } }),
        json!({ "model": "other", "answers": valid["answers"] }),
    ] {
        assert!(parse_scores(&response, &questions).is_err());
    }
}

#[test]
fn model_requires_local_decision_capability_and_configured_context() {
    let valid =
        json!({ "capabilities": ["decision"], "parameters": "temperature 0\nnum_ctx 2048" });
    assert_eq!(validate_show(&valid).unwrap(), 2048);
    for (key, value) in [
        ("remote_host", json!("https://example.invalid")),
        ("remote_model", json!("tev1:cloud")),
        ("capabilities", json!(["completion"])),
        ("parameters", json!("num_ctx 1024")),
        ("parameters", json!("temperature 0")),
    ] {
        let mut bad = valid.clone();
        bad[key] = value;
        assert!(validate_show(&bad).is_err());
    }
}

#[tokio::test]
async fn detects_installed_model_and_sends_systemone_protocol() {
    let (client, server) = mock(vec![
        ("/api/version", 200, json!({"version": "0.40.16"})),
        (
            "/api/tags",
            200,
            json!({"models": [{"name": MODEL, "digest": "a".repeat(64)}]}),
        ),
        (
            "/api/show",
            200,
            json!({"capabilities": ["decision"], "parameters": "num_ctx 2048"}),
        ),
        (
            "/v1/systemone",
            200,
            json!({"model": MODEL, "answers": {"a": {"type": "noul", "noul": 0.8}}}),
        ),
    ])
    .await;
    assert_eq!(client.detect().await.unwrap().configured_context, 2048);
    assert_eq!(client.score("q", &[sample("a")]).await.unwrap()["a"], 0.8);
    let requests = server.await.unwrap();
    assert_eq!(requests[2], json!({"model": MODEL}));
    assert_eq!(requests[3]["model"], MODEL);
    assert_eq!(requests[3]["questions"]["a"]["type"], "noul");
}

#[tokio::test]
async fn outdated_server_and_missing_model_fail_without_inference() {
    let (client, server) = mock(vec![("/api/version", 200, json!({"version": "0.30.10"}))]).await;
    assert!(client
        .detect()
        .await
        .unwrap_err()
        .starts_with("DECISION_UPGRADE_REQUIRED"));
    assert_eq!(server.await.unwrap().len(), 1);
    let (client, server) = mock(vec![
        ("/api/version", 200, json!({"version": "0.40.16"})),
        ("/api/tags", 200, json!({"models": []})),
    ])
    .await;
    assert!(client
        .detect()
        .await
        .unwrap_err()
        .starts_with("DECISION_MODEL_MISSING"));
    assert_eq!(server.await.unwrap().len(), 2);
}

#[tokio::test]
async fn http_errors_are_not_retried_and_provider_body_is_not_exposed() {
    for status in [302, 499, 500] {
        let (client, server) = mock(vec![(
            "/v1/systemone",
            status,
            json!({"private": "secret"}),
        )])
        .await;
        assert_eq!(
            client.score("q", &[sample("a")]).await.unwrap_err(),
            format!("DECISION_HTTP_FAILED: {status}")
        );
        assert_eq!(server.await.unwrap().len(), 1);
    }
}

#[tokio::test]
async fn oversized_response_is_rejected() {
    let (client, server) = mock(vec![(
        "/api/version",
        200,
        json!({"data": "x".repeat(MAX_RESPONSE_BYTES)}),
    )])
    .await;
    assert_eq!(
        client.detect().await.unwrap_err(),
        "DECISION_RESPONSE_TOO_LARGE"
    );
    server.await.unwrap();
}

#[tokio::test]
async fn slow_server_times_out() {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let client = Client {
        endpoint: format!("http://{}", listener.local_addr().unwrap()),
        http: reqwest::Client::builder()
            .no_proxy()
            .timeout(Duration::from_millis(30))
            .build()
            .unwrap(),
    };
    assert_eq!(client.detect().await.unwrap_err(), "DECISION_TIMEOUT");
}

#[tokio::test]
async fn concurrent_probes_do_not_queue_or_block_vault_operations() {
    let _guard = gate().lock().await;
    assert_eq!(probe().await.unwrap_err(), "DECISION_BUSY");
    assert!(!status().deep_search_available);
    assert_eq!(status().search_backend, "substring");
}
