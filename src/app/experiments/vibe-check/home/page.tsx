import Link from "next/link";
import { HOMES } from "@/components/NotchUnlock/home";
import s from "@/components/NotchUnlock/notch.module.css";

export const metadata = {
  title: "Vibe check homes / portfolio experiments",
};

/** plain index of the five home directions for the six aura orbs */
export default function VibeCheckHomes() {
  return (
    <main className={s.page}>
      <h1 className={s.title}>Vibe check homes</h1>
      <ol className={s.list}>
        {HOMES.map((x) => (
          <li key={x.n}>
            <Link href={`/experiments/vibe-check/home/${x.n}`} className={s.item}>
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
