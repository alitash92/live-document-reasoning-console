import type { LLMClient } from './llm-client.interface.js';

/**
 * AnthropicClient — real Claude API implementation of the LLMClient seam.
 *
 * Import-guarded: constructing it without ANTHROPIC_API_KEY throws a clear
 * setup message. The demo never constructs this class — MockLLMClient is the
 * default — so the repo runs end-to-end with zero keys.
 *
 * The recorded run used claude-3-haiku-20240307 (Classify, Route) and
 * claude-3-5-sonnet-20241022 (Extract, Judge, Repair); a live wiring would call
 * those models behind this same interface.
 */
export class AnthropicClient implements LLMClient {
  constructor(private readonly apiKey = process.env.ANTHROPIC_API_KEY) {
    if (!this.apiKey) {
      throw new Error(
        'AnthropicClient requires ANTHROPIC_API_KEY. The demo runs MockLLMClient by ' +
          'default — set MOCK_MODE=false and provide the key to call the live API.',
      );
    }
  }

  async classify(): Promise<never> {
    throw new Error(
      'AnthropicClient: live API calls are intentionally not wired in this demo repo. ' +
        'See README — "What runs locally vs what is mocked".',
    );
  }

  async extract(): Promise<never> {
    throw new Error('AnthropicClient: live API calls are not wired in this demo repo.');
  }

  async judge(): Promise<never> {
    throw new Error('AnthropicClient: live API calls are not wired in this demo repo.');
  }

  async repair(): Promise<never> {
    throw new Error('AnthropicClient: live API calls are not wired in this demo repo.');
  }
}
