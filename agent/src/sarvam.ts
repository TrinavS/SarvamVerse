const BASE_URL = "https://api.sarvam.ai";

export interface CallStats {
  kind: "chat" | "speech-to-text" | "text-to-speech" | "document";
  ms: number;
  inputTokens: number;
  cachedTokens: number;
  outputTokens: number;
}

export type Effort = "low" | "medium" | "high";

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export class SarvamError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

interface ChatResponse {
  choices?: { finish_reason?: string; message?: { content?: string | null } }[];
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
    prompt_tokens_details?: { cached_tokens?: number } | null;
  };
}

export class SarvamClient {
  private readonly apiKey: string;
  private readonly onCall: (stats: CallStats) => void;
  private readonly fetchFn: typeof fetch;
  /** Runs before a billable request. May throw to stop it. */
  private readonly beforeCall: (kind: CallStats["kind"]) => void;

  constructor(
    apiKey: string,
    onCall: (stats: CallStats) => void = () => {},
    fetchFn: typeof fetch = fetch,
    beforeCall: (kind: CallStats["kind"]) => void = () => {},
  ) {
    this.apiKey = apiKey;
    this.onCall = onCall;
    this.fetchFn = fetchFn;
    this.beforeCall = beforeCall;
  }

  /** Returns the reply text, which the API is asked to shape to the schema. */
  async chat(
    messages: ChatMessage[],
    format: { name: string; schema: object },
    signal?: AbortSignal,
    // Plans use about 100 to 200 tokens. This caps the cost and delay of a runaway reply.
    maxTokens = 1024,
    effort: Effort = "low",
  ): Promise<string> {
    // JSON replies occasionally run on until the limit. A second try, with less thinking, nearly always works.
    const reply = (await this.chatOnce(messages, format, maxTokens, effort, signal)) ??
      (await this.chatOnce(messages, format, maxTokens, "low", signal));
    if (reply === null) throw new SarvamError(200, "The reply was cut off twice");
    return reply;
  }

  /** Returns null if the reply hit the token limit. */
  private async chatOnce(
    messages: ChatMessage[],
    format: { name: string; schema: object },
    maxTokens: number,
    effort: Effort,
    signal?: AbortSignal,
  ): Promise<string | null> {
    this.beforeCall("chat");
    const { data, ms } = await this.post<ChatResponse>("/v2/chat/completions", () => ({
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "sarvam-105b",
        messages,
        reasoning_effort: effort,
        temperature: 0.2,
        max_tokens: maxTokens,
        response_format: { type: "json_schema", json_schema: { ...format, strict: true } },
      }),
    }), signal);
    this.onCall({
      kind: "chat",
      ms,
      inputTokens: data.usage?.prompt_tokens ?? 0,
      cachedTokens: data.usage?.prompt_tokens_details?.cached_tokens ?? 0,
      outputTokens: data.usage?.completion_tokens ?? 0,
    });
    const choice = data.choices?.[0];
    if (choice?.finish_reason === "length") return null;
    if (!choice?.message?.content) throw new SarvamError(200, "The reply was empty");
    return choice.message.content;
  }

  /** For clips of up to 30 seconds. Pass "unknown" to detect the language. */
  async transcribe(audio: Blob, filename: string, language = "unknown", signal?: AbortSignal) {
    this.beforeCall("speech-to-text");
    const { data, ms } = await this.post<{ transcript?: string; language_code?: string | null }>(
      "/speech-to-text",
      () => {
        const body = new FormData();
        body.set("file", audio, filename);
        body.set("model", "saaras:v4");
        body.set("mode", "transcribe");
        body.set("language_code", language);
        return { body };
      },
      signal,
    );
    this.onCall({ kind: "speech-to-text", ms, inputTokens: 0, cachedTokens: 0, outputTokens: 0 });
    return { text: data.transcript ?? "", language: data.language_code ?? null };
  }

  /** Returns MP3 audio. */
  async speak(text: string, language: string, signal?: AbortSignal): Promise<Buffer> {
    this.beforeCall("text-to-speech");
    const { data, ms } = await this.post<{ audios?: string[] }>("/text-to-speech", () => ({
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        text: text.slice(0, 2_500),
        language_code: language,
        model: "bulbul:v4-flash",
        output_audio_codec: "mp3",
        enable_preprocessing: true,
      }),
    }), signal);
    this.onCall({ kind: "text-to-speech", ms, inputTokens: 0, cachedTokens: 0, outputTokens: 0 });
    const audio = data.audios?.[0];
    if (!audio) throw new SarvamError(200, "No audio was returned");
    return Buffer.from(audio, "base64");
  }

  /** Reads a scan, photo or Word file. Returns the text of each page. */
  async readDocument(file: Blob, filename: string, signal?: AbortSignal): Promise<string[]> {
    this.beforeCall("document");
    const started = performance.now();
    const { data: job } = await this.post<{ job_id: string }>("/doc-ai/v1/job/parse", () => {
      const body = new FormData();
      body.set("file", file, filename);
      body.set("output_format", "json");
      body.set("content_type", "mixed");
      return { body };
    }, signal);
    const path = `/doc-ai/v1/job/${encodeURIComponent(job.job_id)}`;
    for (const deadline = started + 180_000; ;) {
      const { status, error } = await this.get<{ status: string; error?: { message?: string } | null }>(`${path}/status`, signal);
      if (status === "completed") break;
      // A contract with missing pages would give wrong answers.
      if (status === "partially_completed") throw new SarvamError(200, "Some pages could not be read. Try a clearer copy");
      if (status !== "pending" && status !== "running") throw new SarvamError(200, error?.message ?? "The document could not be read");
      if (performance.now() > deadline) throw new SarvamError(200, "Reading the document took too long");
      await new Promise((resolve) => setTimeout(resolve, 1_000));
    }
    const { documents } = await this.get<{
      documents: { pages: { blocks: { text?: string; reading_order?: number }[] }[] }[];
    }>(`${path}/results`, signal);
    this.onCall({ kind: "document", ms: Math.round(performance.now() - started), inputTokens: 0, cachedTokens: 0, outputTokens: 0 });
    return documents.flatMap(({ pages }) => pages.map(({ blocks }) =>
      [...blocks].sort((a, b) => (a.reading_order ?? 0) - (b.reading_order ?? 0)).map(({ text }) => text ?? "").join("\n\n")));
  }

  private async get<T>(path: string, signal?: AbortSignal): Promise<T> {
    signal?.throwIfAborted();
    const timeout = AbortSignal.timeout(30_000);
    const response = await this.fetchFn(BASE_URL + path, {
      headers: { "api-subscription-key": this.apiKey }, signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
    if (!response.ok) throw new SarvamError(response.status, `Sarvam returned ${response.status}`);
    return (await response.json()) as T;
  }

  private async post<T>(
    path: string,
    init: () => { headers?: Record<string, string>; body: BodyInit },
    signal?: AbortSignal,
  ): Promise<{ data: T; ms: number }> {
    const started = performance.now();
    for (let attempt = 0; ; attempt++) {
      const { headers, body } = init();
      const timeout = AbortSignal.timeout(60_000);
      const response = await this.fetchFn(BASE_URL + path, {
        method: "POST",
        headers: { ...headers, "api-subscription-key": this.apiKey },
        body,
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      });
      if (response.ok) {
        return { data: (await response.json()) as T, ms: Math.round(performance.now() - started) };
      }
      const error = (await response.json().catch(() => null)) as { error?: { message?: string } } | null;
      if (attempt === 0 && [429, 502, 503].includes(response.status)) {
        await new Promise((resolve) => setTimeout(resolve, 1_500));
        signal?.throwIfAborted();
        continue;
      }
      throw new SarvamError(response.status, error?.error?.message ?? `Sarvam returned ${response.status}`);
    }
  }
}
