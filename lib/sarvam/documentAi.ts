import { isLanguageCode, type LanguageCode } from "@/lib/languages";
import { SarvamError, type SarvamHttp } from "./http";
import { fileFromBytes } from "./file";

export interface DocumentAiResult {
  text: string;
  languageCode: LanguageCode;
  pages: number;
}

const TERMINAL = new Set(["completed", "partially_completed", "failed", "rejected"]);

function decodeEntities(input: string): string {
  return input
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#0?39;/gi, "'")
    .replace(/&#x27;/gi, "'");
}

/** Parsed blocks may contain HTML tables; turn them into readable plain text. */
export function htmlToPlainText(input: string): string {
  const withBreaks = input
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(td|th)>/gi, " | ")
    .replace(/<\/tr>/gi, "\n")
    .replace(/<\/(p|div|h[1-6]|li)>/gi, "\n")
    .replace(/<[^>]+>/g, "");
  return decodeEntities(withBreaks)
    .split("\n")
    .map((line) => line.replace(/[ \t]+/g, " ").replace(/(\s*\|\s*)+$/g, "").trim())
    .filter((line) => line.length > 0)
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

interface ParseResultsShape {
  documents?: {
    language?: string;
    page_count?: number;
    pages?: {
      page_num?: number;
      blocks?: { text?: string; reading_order?: number }[];
    }[];
  }[];
}

/** Document AI: POST /doc-ai/v1/job/parse, poll /status, read /results. */
export class DocumentAiClient {
  constructor(
    private readonly http: SarvamHttp,
    private readonly model = "sarvam-vision-v1",
  ) {}

  async parse(input: {
    bytes: Buffer;
    filename: string;
    contentType: string;
    languageCode: LanguageCode;
  }): Promise<DocumentAiResult> {
    const form = new FormData();
    form.append("file", fileFromBytes(input.bytes, input.filename, input.contentType));
    form.append("language", input.languageCode);
    form.append("output_format", "md");
    form.append("content_type", "mixed");
    form.append("model", this.model);

    const started = await this.http.postForm<{
      job_id?: string;
      status?: string;
      run_id?: string;
    }>("document-ai", "/doc-ai/v1/job/parse", form, { timeoutMs: 30_000 });
    if (!started.job_id) {
      throw new SarvamError({
        message: "Document AI didn't return a job id.",
        status: 502,
        code: "document_job_missing",
        product: "document-ai",
      });
    }

    const jobId = started.job_id;
    const deadline = Date.now() + 45_000;
    let status = started.status ?? "pending";

    while (!TERMINAL.has(status)) {
      if (Date.now() > deadline) {
        throw new SarvamError({
          message: "Reading this document took too long. Try one page at a time or a clearer photo.",
          status: 504,
          code: "document_timeout",
          product: "document-ai",
        });
      }
      await this.http.sleepImpl(1800);
      const next = await this.http.getJson<{
        status?: string;
        error?: { message?: string };
        documents?: { error?: { message?: string } }[];
      }>("document-ai", `/doc-ai/v1/job/${encodeURIComponent(jobId)}/status`, {
        timeoutMs: 30_000,
      });
      status = next.status ?? "pending";
      if (status === "failed" || status === "rejected") {
        const providerMessage =
          next.error?.message ??
          next.documents?.find((document) => document.error)?.error?.message ??
          null;
        throw new SarvamError({
          message: "Document AI couldn't read that file. Try a clearer photo or a PDF.",
          status: 422,
          code: "document_parse_failed",
          product: "document-ai",
          providerMessage,
        });
      }
    }

    const results = await this.http.getJson<ParseResultsShape>(
      "document-ai",
      `/doc-ai/v1/job/${encodeURIComponent(jobId)}/results`,
      { timeoutMs: 30_000 },
    );
    const documents = results.documents ?? [];
    const lines: string[] = [];
    let pageCount = 0;

    for (const document of documents) {
      const pages = [...(document.pages ?? [])].sort(
        (a, b) => (a.page_num ?? 0) - (b.page_num ?? 0),
      );
      pageCount += pages.length || document.page_count || 0;
      for (const page of pages) {
        const blocks = [...(page.blocks ?? [])].sort(
          (a, b) => (a.reading_order ?? 0) - (b.reading_order ?? 0),
        );
        for (const block of blocks) {
          const text = htmlToPlainText(block.text ?? "");
          if (text) lines.push(text);
        }
      }
    }

    const text = lines.join("\n\n").trim();
    if (!text) {
      throw new SarvamError({
        message: "We couldn't read any text in that document. Try a clearer, well-lit photo.",
        status: 422,
        code: "document_empty",
        product: "document-ai",
      });
    }

    const detected = documents[0]?.language;
    return {
      text,
      languageCode: isLanguageCode(detected) ? detected : input.languageCode,
      pages: pageCount || 1,
    };
  }
}
