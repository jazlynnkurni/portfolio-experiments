import Link from "next/link";
import { DIRECTIONS } from "@/components/Affirmations/directions";
import s from "@/components/Affirmations/index.module.css";

export const metadata = {
  title: "Affirmations / portfolio experiments",
};

/** plain index of the five affirmation-of-the-day directions */
export default function AffirmationsIndex() {
  return (
    <main className={s.page}>
      <h1 className={s.title}>Affirmation of the day</h1>
      <ol className={s.list}>
        {DIRECTIONS.map((x) => (
          <li key={x.n}>
            <Link href={`/experiments/affirmations/${x.n}`} className={s.item}>
              <span className={s.num}>{String(x.n).padStart(2, "0")}</span>
              <span className={s.name}>
                {x.name}
                <span className={s.idea}>{x.idea}</span>
              </span>
            </Link>
          </li>
        ))}
      </ol>
    </main>
  );
}
