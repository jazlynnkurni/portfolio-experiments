import Link from "next/link";
import { DRIPS } from "@/components/NotchDrip/drips";
import s from "@/components/NotchDrip/drip.module.css";

export const metadata = {
  title: "Notch drip / portfolio experiments",
};

/** plain index of the five ways the notch lets go of the lens */
export default function NotchDripIndex() {
  return (
    <main className={s.page}>
      <h1 className={s.title}>Notch drip</h1>
      <ol className={s.list}>
        {DRIPS.map((x) => (
          <li key={x.n}>
            <Link href={`/experiments/notch-drip/${x.n}`} className={s.item}>
              <span className={s.num}>{String(x.n).padStart(2, "0")}</span>
              <span>
                <span className={s.name}>{x.name}</span>
                <span className={s.idea}>{x.idea}</span>
              </span>
            </Link>
          </li>
        ))}
      </ol>
    </main>
  );
}
