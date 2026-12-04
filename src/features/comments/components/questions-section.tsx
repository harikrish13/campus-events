import Link from "next/link";
import { getComments } from "../queries";
import { CommentForm } from "./comment-forms";
import { CommentItem } from "./comment-item";

// Q&A on the event page (ui-design §4.3, FR-19): questions oldest first, host replies one
// level deep with a Host badge, "Reply" only for the event's host on visible questions.

export async function QuestionsSection({
  eventId,
  isHost,
  cancelled,
  canModerate,
  timeZone,
}: {
  eventId: string;
  isHost: boolean;
  cancelled: boolean;
  canModerate: boolean;
  timeZone: string;
}) {
  const { questions, error } = await getComments(eventId);
  const count = questions.length;

  return (
    <section aria-labelledby="questions-heading" className="flex flex-col gap-4 border-t pt-5">
      <h2 id="questions-heading" className="text-lg font-semibold">Questions ({count})</h2>

      {error ? (
        <div role="alert" className="flex flex-col items-start gap-2 rounded-xl border p-4">
          <p>Couldn&apos;t load the questions.</p>
          <Link href={`/events/${eventId}`} className="inline-flex min-h-11 items-center rounded-lg border px-4 font-medium hover:bg-muted">
            Try again
          </Link>
        </div>
      ) : count === 0 ? (
        <p className="text-muted-foreground">No questions yet — ask the first one.</p>
      ) : (
        <ul aria-label="Questions" className="flex flex-col gap-4">
          {questions.map((q) => (
            <li key={q.id} className="flex flex-col gap-3 rounded-xl border p-4">
              <CommentItem comment={q} eventId={eventId} timeZone={timeZone} canModerate={canModerate}
                canReply={isHost && !cancelled && q.moderation === "visible"} />
              {q.replies.length > 0 && (
                <ul aria-label="Replies" className="ml-4 flex flex-col gap-3 border-l-2 pl-4">
                  {q.replies.map((r) => (
                    <li key={r.id}>
                      <CommentItem comment={r} eventId={eventId} timeZone={timeZone} canModerate={canModerate} canReply={false} />
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      )}

      {cancelled ? (
        <p className="text-sm text-muted-foreground">This event was cancelled — new questions are closed.</p>
      ) : (
        <CommentForm eventId={eventId} label="Ask a question" submitLabel="Post question" />
      )}
    </section>
  );
}
