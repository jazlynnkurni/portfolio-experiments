import Link from "next/link";
import { DIRECTIONS } from "@/components/VitaminPills/field";
import s from "@/components/VitaminPills/vitamin.module.css";

export const metadata = {
  title: "Vitamin pills / portfolio experiments",
};

/** plain index of the five motion directions for the Vitamin P pills */
export default function VitaminPillsIndex() {
  return (
    <main className={s.page}>
      <h1 className={s.title}>Vitamin pills</h1>
      <ol className={s.list}>
        {DIRECTIONS.map((x) => (
          <li key={x.n}>
            <Link href={`/experiments/vitamin-pills/${x.n}`} className={s.item}>
              <span className={s.num}>{String(x.n).padStart(2, "0")}</span>
              <span>
                <span className={s.name}>{x.name}</span>
                <span className={s.idea} style={{ display: "block" }}>{x.idea}</span>
              </span>
            </Link>
          </li>
        ))}
      </ol>
    </main>
  );
}
