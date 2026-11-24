//! 与桌面使用同一适配器；只发送固定样例，不启动桌面或访问真实资料。
#[path = "../src/service/vault/decision.rs"]
mod decision;

#[tokio::main]
async fn main() {
    let args: Vec<_> = std::env::args().skip(1).collect();
    if args == ["--requests"] {
        let (state, candidates) = decision::probe_input();
        println!(
            "{}",
            serde_json::to_string_pretty(&decision::build_batches(&state, &candidates).unwrap())
                .unwrap()
        );
        return;
    }
    if !args.is_empty() {
        eprintln!("Usage: library-decision-probe [--requests]");
        std::process::exit(1);
    }
    match decision::probe().await {
        Ok(report) => {
            println!("{}", serde_json::to_string_pretty(&report).unwrap());
            if !report.sample_passed {
                std::process::exit(2);
            }
        }
        Err(error) => {
            eprintln!("{error}");
            std::process::exit(1);
        }
    }
}
