import ChillaxYo from "@/components/ChillaxYo/ChillaxYo";

export const metadata = {
  title: "Chillax yo",
};

const SETS = ["final", "playroom", "found", "surreal"] as const;
type Set = (typeof SETS)[number];

/**
 * Chillax yo. A typography playground: nine letter sculptures, each its own
 * material and rigid body, dropped into a Rapier world. ?set=playroom,
 * found or surreal loads one of the three material studies; no param is
 * the final mix.
 */
export default async function ChillaxYoPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const raw = (await searchParams).set;
  const set = (SETS as readonly string[]).includes(String(raw)) ? (String(raw) as Set) : "final";
  return <ChillaxYo key={set} collection={set} />;
}
