export type GenerationProviderProtocol = 'aiai-v1' | 'openai-media-v1';
export interface GenerationProviderRuntimeConfiguration {
  readonly baseUrl: string;
  readonly configId: 'generation-provider:primary';
  readonly imageModel: string;
  readonly protocol: GenerationProviderProtocol;
  readonly videoModel: string;
}

export type GenerationKind = 'image' | 'video';
export type GenerationTaskStatus = 'failed' | 'pending' | 'running' | 'succeeded';

export interface GenerationOutputReference {
  readonly contentTaskId?: string;
  readonly dataBase64: string | null;
  readonly mediaType: string | null;
  readonly url: string | null;
}

export interface GenerationTaskSnapshot {
  readonly error: string | null;
  readonly kind: GenerationKind;
  readonly model: string;
  readonly outputs: readonly GenerationOutputReference[];
  readonly provider: GenerationProviderProtocol;
  readonly status: GenerationTaskStatus;
  readonly taskId: string | null;
}

export interface StartGenerationRequest {
  readonly aspectRatio?: '1:1' | '16:9' | '9:16';
  readonly durationSeconds?: number;
  readonly kind: GenerationKind;
  readonly prompt: string;
  readonly referenceUrls?: readonly string[];
  /** First frame for image-to-video: a safe HTTPS URL or an inline image data URL. */
  readonly firstFrame?: string;
  readonly resolution?: string;
}
