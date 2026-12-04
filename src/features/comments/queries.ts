import { getCurrentUser } from "@/features/auth/queries";
import { createClient } from "@/lib/supabase/server";
import type { Database } from "@/types/database";

// Q&A reads (P026). RLS decides the rows: comments of events the user may see; hidden or
// removed ones only for their author and moderators; replies under a hidden question only
// for their author and moderators (D-065).

type ModerationState = Database["public"]["Enums"]["moderation_state"];

export type CommentNode = {
  id: string;
  body: string;
  authorName: string;
  isHostReply: boolean;
  isMine: boolean;
  moderation: ModerationState;
  createdAt: string;
  replies: CommentNode[];
};

/** Questions with their replies (oldest first). Replies whose question isn't readable are dropped. */
export async function getComments(eventId: string): Promise<{ questions: CommentNode[]; error: boolean }> {
  const user = await getCurrentUser();
  if (!user) return { questions: [], error: true };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("comments")
    .select("id, author_id, parent_comment_id, body, is_host_reply, moderation, created_at")
    .eq("event_id", eventId)
    .order("created_at", { ascending: true })
    .order("id")
    .limit(500);
  if (error) return { questions: [], error: true };
  const rows = data ?? [];
  const { data: authors } = rows.length
    ? await supabase.from("profiles").select("id, display_name").in("id", [...new Set(rows.map((r) => r.author_id))])
    : { data: [] };
  const name = new Map((authors ?? []).map((a) => [a.id, a.display_name]));
  const node = (r: (typeof rows)[number]): CommentNode => ({
    id: r.id,
    body: r.body,
    authorName: name.get(r.author_id) ?? "Member",
    isHostReply: r.is_host_reply,
    isMine: r.author_id === user.id,
    moderation: r.moderation,
    createdAt: r.created_at,
    replies: [],
  });
  const questions = rows.filter((r) => r.parent_comment_id === null).map(node);
  const byId = new Map(questions.map((q) => [q.id, q]));
  for (const r of rows) {
    if (r.parent_comment_id) byId.get(r.parent_comment_id)?.replies.push(node(r));
  }
  return { questions, error: false };
}
