import type { FlyerImage, FlyerProvider } from "@/lib/ai/provider";

// TEST-ONLY fake flyer provider (D-068). It lives under tests/, is injected with vi.mock,
// and is never importable from src/ — production builds contain no fake and no switch.

export type FakeBehaviour =
  | { kind: "answer"; text: string }
  | { kind: "error"; error: Error }
  | { kind: "hang" }; // never answers; rejects with AbortError when the signal aborts

export class FakeFlyerProvider implements FlyerProvider {
  behaviour: FakeBehaviour = { kind: "answer", text: "{}" };
  calls: { image: FlyerImage; signal: AbortSignal }[] = [];

  async extract(image: FlyerImage, signal: AbortSignal): Promise<string> {
    this.calls.push({ image, signal });
    const b = this.behaviour;
    if (b.kind === "answer") return b.text;
    if (b.kind === "error") throw b.error;
    return new Promise<string>((_, reject) => {
      signal.addEventListener("abort", () => reject(Object.assign(new Error("This operation was aborted"), { name: "AbortError" })));
    });
  }

  reset() {
    this.behaviour = { kind: "answer", text: "{}" };
    this.calls = [];
  }
}

/** A complete, valid model answer (a fictional event). */
export const VALID_ANSWER = {
  title: "Robot Build Night",
  date: "2027-01-21",
  startTime: "18:00",
  endTime: "20:30",
  location: "Innovation Hall, Room 214",
  category: "Tech",
  description: "Bring a laptop; parts and pizza provided.",
};
