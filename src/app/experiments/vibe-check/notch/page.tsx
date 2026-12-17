import NotchUnlock from "@/components/NotchUnlock/NotchUnlock";
import type { ScanNumber } from "@/components/NotchUnlock/scans";

export const metadata = {
  title: "Vibe check in the notch / portfolio experiments",
};

/** what the Mac notch app loads: the vibe check with the real notch as its
 *  pill (w and h in points, from the app), on a transparent page. ?scan=1..5
 *  picks one of the five face scan directions. ?handoff=1 is the notch-only
 *  app: just the notch and its drip, the website plays the rest. */
export default async function VibeCheckNotch({ searchParams }: { searchParams: Promise<{ [key: string]: string | string[] | undefined }> }) {
  const q = await searchParams;
  const num = (v: string | string[] | undefined, d: number) => {
    const n = Number(Array.isArray(v) ? v[0] : v);
    return Number.isFinite(n) && n > 0 ? n : d;
  };
  const notch = { w: num(q.w, 184), h: num(q.h, 32) };
  // which face scan, until she picks one: ?scan=1..5 are the new directions
  // the aura scan unless ?scan=1..5 asks for one of the earlier directions
  const scan = (q.scan ? Math.min(5, Math.max(1, Math.round(num(q.scan, 1)))) + 5 : 14) as ScanNumber;
  return (
    <>
      {/* see-through, and no dev badge floating over the desktop */}
      <style>{"html, body { background: transparent !important; } nextjs-portal { display: none !important; }"}</style>
      {q.handoff === "1" ? (
        // notch only: the drop falls out and the website catches it
        <NotchUnlock scan={scan} notch={notch} handoff />
      ) : (
        <NotchUnlock scan={scan} home={6} notch={notch} />
      )}
    </>
  );
}
