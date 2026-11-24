// Ported from joyhouse-lifeos/packages/generation-provider; provider protocol only.
import type {
  GenerationKind,
  GenerationOutputReference,
  GenerationProviderRuntimeConfiguration,
  GenerationTaskSnapshot,
  StartGenerationRequest,
} from './aiai-types.ts';

const DEFAULT_TIMEOUT_MS = 30_000;
const MAX_RESPONSE_BYTES = 4 * 1024 * 1024;
const MAX_INLINE_IMAGE_BYTES = 20 * 1024 * 1024;

export class GenerationProviderTransportError extends Error {
  readonly code: string;
  readonly httpStatus: number | null;
  readonly retryable: boolean;
  readonly insufficientWallet: boolean;
  /** Paid submission certainty is independent of network retryability. */
  readonly submissionOutcome: 'not-submitted' | 'rejected' | 'unknown';

  public constructor(
    code: string,
    message: string,
    options: {
      readonly httpStatus?: number | null;
      readonly retryable?: boolean;
      readonly insufficientWallet?: boolean;
      readonly submissionOutcome?: 'not-submitted' | 'rejected' | 'unknown';
    } = {},
  ) {
    super(message);
    this.name = 'GenerationProviderTransportError';
    this.code = code;
    this.httpStatus = options.httpStatus ?? null;
    this.retryable = options.retryable ?? false;
    this.insufficientWallet = options.insufficientWallet ?? false;
    this.submissionOutcome = options.submissionOutcome ?? 'unknown';
  }
}

export interface GenerationProviderAdapter {
  readonly protocol: 'aiai-v1' | 'openai-media-v1';
  listModels(options: GenerationProviderCallOptions): Promise<readonly string[]>;
  poll(
    kind: GenerationKind,
    taskId: string,
    options: GenerationProviderCallOptions,
  ): Promise<GenerationTaskSnapshot>;
  start(
    request: StartGenerationRequest,
    options: GenerationProviderCallOptions,
  ): Promise<GenerationTaskSnapshot>;
}

export interface GenerationProviderCallOptions {
  readonly apiKey: string;
  readonly config: GenerationProviderRuntimeConfiguration;
  readonly fetch?: typeof globalThis.fetch;
  readonly signal?: AbortSignal;
  readonly timeoutMs?: number;
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function nonEmpty(value: unknown, maximum: number): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= maximum;
}

function isLoopbackHostname(hostname: string): boolean {
  const normalized = hostname.toLocaleLowerCase('en-US');
  return (
    normalized === 'localhost' ||
    normalized.endsWith('.localhost') ||
    normalized === '[::1]' ||
    normalized === '::1' ||
    /^127(?:\.[0-9]{1,3}){3}$/u.test(normalized)
  );
}

export function normalizeGenerationProviderBaseUrl(value: string, protocol: 'aiai-v1' | 'openai-media-v1' = 'aiai-v1'): string {
  if (!nonEmpty(value, 2_048)) {
    throw new GenerationProviderTransportError(
      'GENERATION_PROVIDER_BASE_URL_INVALID',
      'API Base URL 必须包含 1 到 2048 个字符。',
    );
  }
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    throw new GenerationProviderTransportError(
      'GENERATION_PROVIDER_BASE_URL_INVALID',
      'API Base URL 不是有效 URL。',
    );
  }
  if (
    url.username !== '' ||
    url.password !== '' ||
    url.search !== '' ||
    url.hash !== '' ||
    (url.protocol !== 'https:' && !(url.protocol === 'http:' && isLoopbackHostname(url.hostname)))
  ) {
    throw new GenerationProviderTransportError(
      'GENERATION_PROVIDER_BASE_URL_UNSAFE',
      '远程生成 Provider 必须使用 HTTPS；HTTP 只允许本机回环地址，且 URL 不能包含凭证、查询或片段。',
    );
  }
  const path = url.pathname.replace(/\/+$/u, '');
  const apiRoot = /\/(?:api\/)?v1$/u.test(path) ? path : `${path}/${protocol === 'openai-media-v1' ? 'v1' : 'api/v1'}`;
  return `${url.origin}${apiRoot}`;
}

export function generationProviderEndpoint(
  config: GenerationProviderRuntimeConfiguration,
  target: 'image-poll' | 'image-start' | 'models' | 'video-poll' | 'video-start',
  taskId?: string,
): string {
  assertGenerationProviderRuntimeConfiguration(config);
  const base = normalizeGenerationProviderBaseUrl(config.baseUrl);
  switch (target) {
    case 'models':
      return `${base}/models`;
    case 'image-start':
      return `${base}/images/generations`;
    case 'video-start':
      return config.protocol === 'openai-media-v1' ? `${base}/videos` : `${base}/videos/generations`;
    case 'image-poll':
      return `${base}/images/${encodeTaskId(taskId)}`;
    case 'video-poll':
      return config.protocol === 'openai-media-v1' ? `${base}/videos/${encodeTaskId(taskId)}` : `${base}/video/${encodeTaskId(taskId)}/result`;
  }
}

function encodeTaskId(value: string | undefined): string {
  if (value === undefined || !/^[A-Za-z0-9._:-]{1,256}$/u.test(value)) {
    throw new GenerationProviderTransportError(
      'GENERATION_PROVIDER_TASK_ID_INVALID',
      '生成任务 ID 无效。',
    );
  }
  return encodeURIComponent(value);
}

export function runtimeGenerationConfiguration(
  baseUrl: string,
  imageModel: string,
  videoModel: string,
  protocol: 'aiai-v1' | 'openai-media-v1' = 'aiai-v1',
): GenerationProviderRuntimeConfiguration {
  const config = {
    baseUrl: normalizeGenerationProviderBaseUrl(baseUrl, protocol),
    configId: 'generation-provider:primary' as const,
    imageModel: imageModel.trim(),
    protocol,
    videoModel: videoModel.trim(),
  };
  assertGenerationProviderRuntimeConfiguration(config);
  return config;
}

export function assertGenerationProviderRuntimeConfiguration(
  value: unknown,
): asserts value is GenerationProviderRuntimeConfiguration {
  if (
    !record(value) ||
    value.configId !== 'generation-provider:primary' ||
    !['aiai-v1', 'openai-media-v1'].includes(value.protocol as string) ||
    !nonEmpty(value.baseUrl, 2_048) ||
    !nonEmpty(value.imageModel, 256) ||
    !nonEmpty(value.videoModel, 256) ||
    Object.keys(value).some(
      (key) => !['baseUrl', 'configId', 'imageModel', 'protocol', 'videoModel'].includes(key),
    )
  ) {
    throw new GenerationProviderTransportError(
      'GENERATION_PROVIDER_CONFIGURATION_INVALID',
      'Generation Provider runtime configuration is invalid.',
    );
  }
  normalizeGenerationProviderBaseUrl(value.baseUrl);
}

function headers(apiKey: string): Headers {
  const cleaned = apiKey.trim();
  if (cleaned.length === 0 || /\r|\n/u.test(cleaned)) {
    throw new GenerationProviderTransportError(
      'GENERATION_PROVIDER_CREDENTIAL_REQUIRED',
      'AIAI 生成 Provider 必须配置 API Key。',
    );
  }
  return new Headers({
    accept: 'application/json',
    authorization: `Bearer ${cleaned}`,
    'content-type': 'application/json',
    'user-agent': 'JoyHouse-LifeOS/0.4.1-provider',
  });
}

function providerError(value: Record<string, unknown>): string | null {
  const candidates = [
    value.error_message,
    typeof value.error === 'string' ? value.error : null,
    record(value.error) ? value.error.message : null,
  ];
  const text = candidates.find(
    (candidate) => typeof candidate === 'string' && candidate.trim().length > 0,
  );
  return typeof text === 'string' ? text.replace(/\s+/gu, ' ').trim().slice(0, 1_000) : null;
}

async function readJson(response: Response): Promise<Record<string, unknown>> {
  const reader = response.body?.getReader();
  if (reader === undefined) {
    throw new GenerationProviderTransportError(
      'GENERATION_PROVIDER_RESPONSE_EMPTY',
      '生成 Provider 返回了空响应。',
      { httpStatus: response.status },
    );
  }
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const chunk = await reader.read();
    if (chunk.done) break;
    size += chunk.value.byteLength;
    if (size > MAX_RESPONSE_BYTES) {
      await reader.cancel();
      throw new GenerationProviderTransportError(
        'GENERATION_PROVIDER_RESPONSE_TOO_LARGE',
        '生成 Provider 响应超过 4 MiB 上限。',
        { httpStatus: response.status },
      );
    }
    chunks.push(chunk.value);
  }
  const body = Buffer.concat(chunks.map((chunk) => Buffer.from(chunk))).toString('utf8');
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    throw new GenerationProviderTransportError(
      'GENERATION_PROVIDER_RESPONSE_INVALID',
      '生成 Provider 没有返回有效 JSON。',
      { httpStatus: response.status },
    );
  }
  if (!record(parsed)) {
    throw new GenerationProviderTransportError(
      'GENERATION_PROVIDER_RESPONSE_INVALID',
      '生成 Provider 返回的 JSON 结构无效。',
      { httpStatus: response.status },
    );
  }
  if (!response.ok) {
    const rejectionCode = record(parsed.error) ? parsed.error.code : parsed.code;
    const message = providerError(parsed) ?? `HTTP ${response.status}`;
    throw new GenerationProviderTransportError(
      `GENERATION_PROVIDER_HTTP_${response.status}`,
      message.replace(/\s+/gu, ' ').trim().slice(0, 1_000),
      {
        httpStatus: response.status,
        retryable: response.status === 429 || response.status >= 500,
        insufficientWallet: response.status === 403 && rejectionCode === 'insufficient_user_quota',
        submissionOutcome: [400, 401, 402, 403, 404, 413, 422, 429].includes(response.status)
          ? 'rejected'
          : 'unknown',
      },
    );
  }
  return parsed;
}

async function requestJson(
  url: string,
  init: RequestInit,
  options: GenerationProviderCallOptions,
): Promise<Record<string, unknown>> {
  if (options.signal?.aborted) throw new GenerationProviderTransportError('GENERATION_PROVIDER_CANCELLED','Request cancelled before submission.',{submissionOutcome:'not-submitted'});
  const controller = new AbortController();
  const timeout = setTimeout(
    () => controller.abort('timeout'),
    options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
  );
  const abort = () => controller.abort(options.signal?.reason);
  options.signal?.addEventListener('abort', abort, { once: true });
  try {
    const response = await (options.fetch ?? globalThis.fetch)(url, {
      ...init,
      redirect: 'error',
      signal: controller.signal,
    });
    return await readJson(response);
  } catch (error) {
    if (error instanceof GenerationProviderTransportError) throw error;
    if (controller.signal.aborted) {
      throw new GenerationProviderTransportError(
        options.signal?.aborted ? 'GENERATION_PROVIDER_CANCELLED' : 'GENERATION_PROVIDER_TIMEOUT',
        options.signal?.aborted ? '生成 Provider 请求已取消。' : '生成 Provider 请求超时。',
        { retryable: !options.signal?.aborted },
      );
    }
    throw new GenerationProviderTransportError(
      'GENERATION_PROVIDER_NETWORK_ERROR',
      error instanceof Error ? error.message : String(error),
      { retryable: true },
    );
  } finally {
    clearTimeout(timeout);
    options.signal?.removeEventListener('abort', abort);
  }
}

function safeOutputUrl(value: unknown): string | null {
  if (!nonEmpty(value, 4_096)) return null;
  try {
    const url = new URL(value);
    if (
      url.username !== '' ||
      url.password !== '' ||
      (url.protocol !== 'https:' && !(url.protocol === 'http:' && isLoopbackHostname(url.hostname)))
    ) {
      return null;
    }
    return url.toString();
  } catch {
    return null;
  }
}

const MAX_REFERENCE_CHARACTERS = 6 * 1024 * 1024;
function safeReference(value: unknown): value is string {
  if (typeof value !== 'string' || value.length === 0 || value.length > MAX_REFERENCE_CHARACTERS) return false;
  return /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/u.test(value) || safeOutputUrl(value) !== null;
}

function inlineImage(value: unknown): GenerationOutputReference | null {
  if (typeof value !== 'string' || value.length === 0) return null;
  const maximumCharacters = Math.ceil((MAX_INLINE_IMAGE_BYTES * 4) / 3) + 8;
  if (value.length > maximumCharacters || !/^[A-Za-z0-9+/]+={0,2}$/u.test(value)) return null;
  return { dataBase64: value, mediaType: 'image/png', url: null };
}

function output(value: unknown, kind: GenerationKind): GenerationOutputReference | null {
  if (!record(value)) return null;
  const url = safeOutputUrl(value.url);
  if (url !== null) {
    return {
      dataBase64: null,
      mediaType: kind === 'image' ? 'image/*' : 'video/*',
      url,
    };
  }
  return kind === 'image' ? inlineImage(value.b64_json) : null;
}

function outputs(
  value: Record<string, unknown>,
  kind: GenerationKind,
): GenerationOutputReference[] {
  const candidates: GenerationOutputReference[] = [];
  const arrays = [value.data, value.output, value.result, value.video_result];
  for (const array of arrays) {
    if (!Array.isArray(array)) continue;
    for (const item of array) {
      const parsed = output(item, kind);
      if (parsed !== null) candidates.push(parsed);
    }
  }
  const direct = safeOutputUrl(kind === 'video' ? value.video_url : value.image_url);
  if (direct !== null) {
    candidates.push({
      dataBase64: null,
      mediaType: kind === 'image' ? 'image/*' : 'video/*',
      url: direct,
    });
  }
  return candidates.filter(
    (candidate, index) =>
      candidates.findIndex(
        (other) => other.url === candidate.url && other.dataBase64 === candidate.dataBase64,
      ) === index,
  );
}

function providerStatus(value: Record<string, unknown>): string | null {
  for (const status of [value.status, value.task_status]) {
    if (typeof status === 'string') return status.toLocaleLowerCase('en-US');
  }
  return null;
}

function taskId(value: Record<string, unknown>): string | null {
  for (const candidate of [value.task_id, value.id]) {
    if (typeof candidate === 'string' && /^[A-Za-z0-9._:-]{1,256}$/u.test(candidate)) {
      return candidate;
    }
  }
  return null;
}

function normalizeTask(
  value: Record<string, unknown>,
  kind: GenerationKind,
  model: string,
  phase: 'poll' | 'start',
  protocol: GenerationProviderRuntimeConfiguration['protocol'] = 'aiai-v1',
): GenerationTaskSnapshot {
  const generated = outputs(value, kind);
  const id = taskId(value);
  const status = providerStatus(value);
  const errorValue = providerError(value);
  if (protocol === 'openai-media-v1' && kind === 'video' && status === 'completed' && id && !generated.length && !errorValue) generated.push({contentTaskId:id, dataBase64:null, mediaType:'video/*', url:null});
  let normalized: GenerationTaskSnapshot['status'];
  if (generated.length > 0 || ['completed', 'succeed', 'succeeded'].includes(status ?? '')) {
    normalized = generated.length > 0 ? 'succeeded' : 'failed';
  } else if (['failed', 'cancelled', 'canceled'].includes(status ?? '') || errorValue !== null) {
    normalized = 'failed';
  } else if (['pending', 'processing', 'queued'].includes(status ?? '')) {
    normalized = 'pending';
  } else if (['running', 'in_progress'].includes(status ?? '')) {
    normalized = 'running';
  } else if (phase === 'start' && id !== null) {
    normalized = 'pending';
  } else {
    throw new GenerationProviderTransportError(
      'GENERATION_PROVIDER_RESPONSE_INVALID',
      '生成 Provider 返回了无法识别的任务状态。',
    );
  }
  return {
    error:
      normalized === 'failed'
        ? (errorValue?.replace(/\s+/gu, ' ').trim().slice(0, 1_000) ?? '生成任务未返回可用输出。')
        : null,
    kind,
    model: typeof value.model === 'string' ? value.model.slice(0, 256) : model,
    outputs: generated,
    provider: protocol,
    status: normalized,
    taskId: id,
  };
}

function startBody(
  request: StartGenerationRequest,
  config: GenerationProviderRuntimeConfiguration,
): Record<string, unknown> {
  if (!nonEmpty(request.prompt, 20_000)) {
    throw new GenerationProviderTransportError(
      'GENERATION_PROVIDER_PROMPT_INVALID',
      '生成提示词必须包含 1 到 20000 个字符。',
    );
  }
  const references = request.referenceUrls ?? [];
  if (references.length > 8 || references.some((url) => safeOutputUrl(url) === null)) {
    throw new GenerationProviderTransportError(
      'GENERATION_PROVIDER_REFERENCE_INVALID',
      '生成参考图必须是至多 8 个安全的 HTTPS 或本机回环 URL。',
    );
  }
  if (request.firstFrame !== undefined && (request.kind !== 'video' || !safeReference(request.firstFrame))) {
    throw new GenerationProviderTransportError(
      'GENERATION_PROVIDER_REFERENCE_INVALID',
      '首帧参考图必须是安全的 HTTPS 或本机回环 URL，或内联图片数据。',
    );
  }
  if (
    request.durationSeconds !== undefined &&
    (!Number.isInteger(request.durationSeconds) ||
      request.durationSeconds < 1 ||
      request.durationSeconds > 60)
  ) {
    throw new GenerationProviderTransportError(
      'GENERATION_PROVIDER_DURATION_INVALID',
      '视频时长必须是 1 到 60 秒的整数。',
    );
  }
  if (request.resolution !== undefined && !nonEmpty(request.resolution, 64)) {
    throw new GenerationProviderTransportError(
      'GENERATION_PROVIDER_RESOLUTION_INVALID',
      '生成分辨率参数无效。',
    );
  }
  if (config.protocol === 'openai-media-v1') {
    if (references.length) throw new GenerationProviderTransportError('GENERATION_PROVIDER_REFERENCE_INVALID', 'This adapter currently supports text-to-media only.', { submissionOutcome: 'not-submitted' });
    return request.kind === 'image' ? {model: config.imageModel, prompt: request.prompt.trim(), n: 1, size: request.resolution ?? '1024x1024', response_format: 'url'} : {model: config.videoModel, prompt: request.prompt.trim(), seconds: String(request.durationSeconds ?? 5), size: request.aspectRatio === '9:16' ? '720x1280' : request.aspectRatio === '1:1' ? '720x720' : '1280x720', ...(request.firstFrame === undefined ? {} : { input_reference: request.firstFrame })};
  }
  let videoSpecification: Record<string, unknown> = {};
  if (request.kind === 'video' && config.videoModel === 'kling-video-v3') {
    // Kling's model guide says 3–15s, but the shared gateway schema says 4–15s.
    // Use their intersection; never silently increase the confirmed duration.
    if (
      request.durationSeconds !== undefined &&
      (request.durationSeconds < 4 || request.durationSeconds > 15)
    ) {
      throw new GenerationProviderTransportError(
        'GENERATION_PROVIDER_DURATION_INVALID',
        'Kling V3 当前采用公共网关与模型文档的共同范围：4–15 秒；建议首测使用 5 秒。',
      );
    }
    if (request.resolution !== undefined) {
      const resolution = request.resolution.trim().toLocaleLowerCase('en-US');
      if (resolution !== '720p' && resolution !== '1080p') {
        throw new GenerationProviderTransportError(
          'GENERATION_PROVIDER_RESOLUTION_INVALID',
          'Kling V3 当前只支持明确映射的 720p 或 1080p。',
        );
      }
      videoSpecification = { quality: resolution === '1080p' ? 'pro' : 'std' };
    }
  } else if (request.kind === 'video' && request.resolution !== undefined) {
    videoSpecification = { resolution: request.resolution };
  }
  const images = [...references, ...(request.firstFrame === undefined ? [] : [request.firstFrame])];
  return {
    async: true,
    model: request.kind === 'image' ? config.imageModel : config.videoModel,
    prompt: request.prompt.trim(),
    ...(request.aspectRatio === undefined ? {} : { aspect_ratio: request.aspectRatio }),
    ...(request.durationSeconds === undefined ? {} : { duration: request.durationSeconds }),
    ...(images.length === 0
      ? {}
      : { image: images.length === 1 ? images[0] : images }),
    ...(request.kind === 'image'
      ? request.resolution === undefined
        ? {}
        : { size: request.resolution }
      : videoSpecification),
    ...(request.kind === 'image' ? { n: 1, response_format: 'url' } : {}),
  };
}

export class CompatibleMediaProviderAdapter implements GenerationProviderAdapter {
  public readonly protocol = 'aiai-v1' as const;

  public async listModels(options: GenerationProviderCallOptions): Promise<readonly string[]> {
    const json = await requestJson(
      generationProviderEndpoint(options.config, 'models'),
      { headers: headers(options.apiKey), method: 'GET' },
      options,
    );
    if (!Array.isArray(json.data)) {
      throw new GenerationProviderTransportError(
        'GENERATION_PROVIDER_MODELS_INVALID',
        '生成 Provider 没有返回 OpenAI-compatible 模型列表。',
      );
    }
    const models = json.data.flatMap((item) =>
      record(item) && nonEmpty(item.id, 256) ? [item.id.trim()] : [],
    );
    if (models.length === 0) {
      throw new GenerationProviderTransportError(
        'GENERATION_PROVIDER_MODELS_EMPTY',
        '当前凭证没有返回可用模型。',
      );
    }
    return [...new Set(models)].sort();
  }

  public async start(
    request: StartGenerationRequest,
    options: GenerationProviderCallOptions,
  ): Promise<GenerationTaskSnapshot> {
    const target = request.kind === 'image' ? 'image-start' : 'video-start';
    const model = request.kind === 'image' ? options.config.imageModel : options.config.videoModel;
    let endpoint: string;
    let init: RequestInit;
    try {
      endpoint = generationProviderEndpoint(options.config, target);
      init = {
        body: JSON.stringify(startBody(request, options.config)),
        headers: headers(options.apiKey),
        method: 'POST',
      };
    } catch (error) {
      if (error instanceof GenerationProviderTransportError) {
        throw new GenerationProviderTransportError(error.code, error.message, {
          submissionOutcome: 'not-submitted',
        });
      }
      throw error;
    }
    const json = await requestJson(endpoint, init, options);
    return normalizeTask(json, request.kind, model, 'start', options.config.protocol);
  }

  public async poll(
    kind: GenerationKind,
    taskIdValue: string,
    options: GenerationProviderCallOptions,
  ): Promise<GenerationTaskSnapshot> {
    const target = kind === 'image' ? 'image-poll' : 'video-poll';
    const model = kind === 'image' ? options.config.imageModel : options.config.videoModel;
    const json = await requestJson(
      generationProviderEndpoint(options.config, target, taskIdValue),
      { headers: headers(options.apiKey), method: 'GET' },
      options,
    );
    const result = normalizeTask(json, kind, model, 'poll', options.config.protocol);
    // Observed AIAI Kling/Seedance gateway: POST yields a 19-digit gateway handle,
    // while GET of that exact authenticated handle returns the upstream UUID.
    // The stable port must keep polling the gateway handle, never the UUID.
    if (
      options.config.protocol === 'aiai-v1' && kind === 'video' &&
      ['kling-video-v3', 'doubao-seedance-2.0'].includes(model) &&
      result.model === model &&
      /^\d{19}$/u.test(taskIdValue) &&
      typeof result.taskId === 'string' &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu.test(result.taskId)
    ) {
      return { ...result, taskId: taskIdValue };
    }
    if (result.taskId !== null && result.taskId !== taskIdValue) throw new GenerationProviderTransportError('GENERATION_PROVIDER_TASK_MISMATCH','Provider returned a different task.',{submissionOutcome:'not-submitted'});
    return { ...result, taskId: taskIdValue };
  }
}

export function generationProviderAdapter(
  config: GenerationProviderRuntimeConfiguration,
): GenerationProviderAdapter {
  assertGenerationProviderRuntimeConfiguration(config);
  switch (config.protocol) {
    case 'openai-media-v1':
    case 'aiai-v1':
      return new CompatibleMediaProviderAdapter();
  }
}

export async function testGenerationProviderConnection(
  options: GenerationProviderCallOptions,
): Promise<{
  readonly imageModelAvailable: boolean;
  readonly models: readonly string[];
  readonly videoModelAvailable: boolean;
}> {
  const models = await generationProviderAdapter(options.config).listModels(options);
  return {
    imageModelAvailable: models.includes(options.config.imageModel),
    models,
    videoModelAvailable: models.includes(options.config.videoModel),
  };
}

// Compatibility export for the previously shipped legacy adapter.
export { CompatibleMediaProviderAdapter as AiaiGenerationProviderAdapter };
