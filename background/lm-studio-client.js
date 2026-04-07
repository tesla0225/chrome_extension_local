export class LMStudioClient {
  constructor(baseUrl = 'http://localhost:1234/v1') {
    this.baseUrl = baseUrl;
    this.model = null;
  }

  async detectModel() {
    const res = await fetch(`${this.baseUrl}/models`);
    const data = await res.json();
    if (data.data && data.data.length > 0) {
      this.model = data.data[0].id;
      return this.model;
    }
    throw new Error('No models loaded in LM Studio');
  }

  async chat(messages, options = {}) {
    if (!this.model) await this.detectModel();

    const body = {
      model: this.model,
      messages,
      temperature: options.temperature ?? 0.2,
      max_tokens: options.maxTokens ?? 2048,
      stream: false
    };

    if (options.jsonSchema) {
      body.response_format = {
        type: 'json_schema',
        json_schema: {
          name: 'browser_action',
          strict: true,
          schema: options.jsonSchema
        }
      };
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(
      () => controller.abort(),
      options.timeout ?? 60000
    );

    try {
      const res = await fetch(`${this.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: controller.signal
      });

      if (!res.ok) {
        throw new Error(`LM Studio API error: ${res.status} ${res.statusText}`);
      }

      const data = await res.json();
      return data.choices[0].message.content;
    } finally {
      clearTimeout(timeoutId);
    }
  }

  async healthCheck() {
    try {
      const res = await fetch(`${this.baseUrl}/models`, {
        signal: AbortSignal.timeout(5000)
      });
      return res.ok;
    } catch {
      return false;
    }
  }
}
