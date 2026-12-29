import type { DataRepo } from "@/lib/db/repo";
import type { ElderRow, MessageRow, ReminderRow } from "@/lib/db/types";
import { AppError } from "@/lib/server/api";
import { hashElderToken } from "@/lib/server/security";

export async function requireOwnedElder(
  repo: DataRepo,
  ownerId: string,
  elderId: string,
): Promise<ElderRow> {
  const elder = await repo.getElder(elderId);
  if (!elder || elder.owner_id !== ownerId) {
    throw new AppError("That parent isn't in your account.", {
      status: 404,
      code: "elder_not_found",
    });
  }
  return elder;
}

export async function requireOwnedMessage(
  repo: DataRepo,
  ownerId: string,
  messageId: string,
): Promise<{ message: MessageRow; elder: ElderRow }> {
  const message = await repo.getMessage(messageId);
  if (!message) {
    throw new AppError("That message was not found.", {
      status: 404,
      code: "message_not_found",
    });
  }
  const elder = await requireOwnedElder(repo, ownerId, message.elder_id);
  return { message, elder };
}

export async function requireOwnedReminder(
  repo: DataRepo,
  ownerId: string,
  reminderId: string,
): Promise<{ reminder: ReminderRow; elder: ElderRow }> {
  const reminder = await repo.getReminder(reminderId);
  if (!reminder) {
    throw new AppError("That reminder was not found.", {
      status: 404,
      code: "reminder_not_found",
    });
  }
  const elder = await requireOwnedElder(repo, ownerId, reminder.elder_id);
  return { reminder, elder };
}

/** Resolve a plaintext link token to an elder without revealing whether it existed. */
export async function resolveElderByToken(repo: DataRepo, token: string): Promise<ElderRow> {
  const tokenHash = hashElderToken(token);
  const link = await repo.findActiveLinkByTokenHash(tokenHash, new Date().toISOString());
  if (!link) {
    throw new AppError("This link has expired. Ask your family for a new one.", {
      status: 404,
      code: "link_invalid",
    });
  }
  const elder = await repo.getElder(link.elder_id);
  if (!elder) {
    throw new AppError("This link has expired. Ask your family for a new one.", {
      status: 404,
      code: "link_invalid",
    });
  }
  return elder;
}

/** Elder actions (reply, paper, upload) need the elder's own consent first. */
export async function requireElderConsent(repo: DataRepo, elder: ElderRow): Promise<void> {
  const consent = await repo.getConsent(elder.owner_id, elder.id, "elder");
  if (!consent) {
    throw new AppError("Please read and give consent on this page before continuing.", {
      status: 403,
      code: "consent_required",
    });
  }
}
