import { todayInIndia } from "@/lib/sarvam/time";
import { SarvamError, type SarvamHttp } from "./http";

export interface PrismScore {
  callToday: number;
  action: "call_now" | "send_voice_note" | "wait";
  confidence: number;
}

export interface PrismInput {
  elderName: string;
  relation: string;
  daysSinceLastContact: number | null;
  sender: "member" | "elder";
  text: string;
  summary: string | null;
  openReminders: { text: string; dueDate: string | null }[];
}

/** Sarvam Prism: POST /v2/systemone (calibrated probabilities, no generated text). */
export class PrismClient {
  constructor(
    private readonly http: SarvamHttp,
    private readonly model = "sarvam-prism",
  ) {}

  async scoreCall(input: PrismInput): Promise<PrismScore> {
    const state = {
      today: todayInIndia(),
      timeZone: "Asia/Kolkata",
      parent: { name: input.elderName, relation: input.relation },
      daysSinceLastContact: input.daysSinceLastContact,
      latestMessage: { sender: input.sender, text: input.text, summary: input.summary },
      openReminders: input.openReminders,
    };

    const response = await this.http.postJson<{
      model?: string;
      answers?: Record<string, { type?: string; noul?: number; choice?: string; confidence?: number }>;
    }>("prism", "/v2/systemone", {
      model: this.model,
      state,
      questions: {
        call_today: {
          type: "noul",
          instructions:
            "Should the member call this parent today, given the days since their last exchange, the latest message and the open family reminders?",
          criteria: {
            true: "There is a warm, time-sensitive or emotionally important reason to call today, or the silence has grown long enough that a call would help.",
            false: "There is no particular reason to call today; a message later is enough.",
          },
        },
        best_action: {
          type: "choice",
          instructions: "What is the single best action for the member today?",
          criteria: {
            call_now: "Pick up the phone and call the parent today.",
            send_voice_note: "Send a voice note today and offer to call soon.",
            wait: "No outreach is needed today; wait for a natural moment.",
          },
        },
      },
    });

    const callAnswer = response.answers?.call_today;
    const actionAnswer = response.answers?.best_action;
    if (!callAnswer || callAnswer.type !== "noul" || typeof callAnswer.noul !== "number") {
      throw new SarvamError({
        message: "Sarvam Prism returned no call score. Retry this step.",
        status: 502,
        code: "prism_invalid_answer",
        product: "prism",
      });
    }
    if (!actionAnswer || actionAnswer.type !== "choice" || typeof actionAnswer.choice !== "string") {
      throw new SarvamError({
        message: "Sarvam Prism returned no action. Retry this step.",
        status: 502,
        code: "prism_invalid_answer",
        product: "prism",
      });
    }
    const action =
      actionAnswer.choice === "call_now" ||
      actionAnswer.choice === "send_voice_note" ||
      actionAnswer.choice === "wait"
        ? actionAnswer.choice
        : "wait";

    return {
      callToday: Math.max(0, Math.min(1, callAnswer.noul)),
      action,
      confidence: Math.max(0, Math.min(1, actionAnswer.confidence ?? 0)),
    };
  }
}
