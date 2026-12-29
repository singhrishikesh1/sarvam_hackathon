import { describe, expect, it } from "vitest";

import { MemoryStorage } from "@/lib/storage";
import { orphanUploads, ownerUploadPrefixes } from "@/lib/upload-rules";

describe("orphan uploads on account deletion", () => {
  it("keeps files that a record points at and finds the rest", () => {
    const uploaded = ["messages/u1/a.webm", "messages/u1/b.webm", "voices/u1/v.wav"];
    const referenced = ["messages/u1/a.webm", "voices/u1/v.wav"];
    expect(orphanUploads(uploaded, referenced)).toEqual(["messages/u1/b.webm"]);
    expect(orphanUploads(referenced, referenced)).toEqual([]);
  });

  it("covers the member's folders and each parent's folders", () => {
    expect(ownerUploadPrefixes("u1", ["e1", "e2"])).toEqual([
      "messages/u1",
      "voices/u1",
      "dictate/u1",
      "replies/e1",
      "documents/e1",
      "replies/e2",
      "documents/e2",
    ]);
  });

  it("lists only the objects under a prefix, and removal empties it", async () => {
    const storage = new MemoryStorage();
    await storage.upload("messages/u1/one.webm", Buffer.from("a"), "audio/webm");
    await storage.upload("messages/u1/two.webm", Buffer.from("b"), "audio/webm");
    await storage.upload("messages/u2/other.webm", Buffer.from("c"), "audio/webm");

    expect(await storage.list("messages/u1")).toEqual([
      "messages/u1/one.webm",
      "messages/u1/two.webm",
    ]);

    const orphans = orphanUploads(await storage.list("messages/u1"), ["messages/u1/one.webm"]);
    expect(orphans).toEqual(["messages/u1/two.webm"]);
    await storage.remove(orphans);
    expect(await storage.list("messages/u1")).toEqual(["messages/u1/one.webm"]);
    expect(await storage.list("messages/u2")).toEqual(["messages/u2/other.webm"]);
  });
});
