import { notFound } from "next/navigation";
import HomeDirections from "@/components/HomeDirections/HomeDirections";
import "../../../sandbox/revamp.css";

const NAMES = ["", "Scene first", "The caption is the intro", "Scenes at the end", "Side by side", "Her local time"];

export const dynamicParams = false;

export function generateStaticParams() {
  return [1, 2, 3, 4, 5].map((n) => ({ n: String(n) }));
}

export async function generateMetadata({ params }: { params: Promise<{ n: string }> }) {
  const { n } = await params;
  return { title: `Home ${n}, ${NAMES[Number(n)]} / portfolio experiments` };
}

export default async function HomeDirectionPage({ params }: { params: Promise<{ n: string }> }) {
  const { n } = await params;
  const i = Number(n);
  if (!(i >= 1 && i <= 5)) notFound();
  return (
    <>
      {/* these directions are light only for now: the pieces feather into paper */}
      <script dangerouslySetInnerHTML={{ __html: `document.documentElement.setAttribute("data-theme","light")` }} />
      <HomeDirections n={i} />
      {/* the bottom tab bar on phones, as on the sandbox: the nav pill hides under 640px */}
      <script dangerouslySetInnerHTML={{ __html: `window.TABBAR_HOME=${JSON.stringify(process.env.NODE_ENV === "development" ? "http://localhost:5330" : "https://jazlynnwashere.com")};` }} />
      <script src="/tabbar.js?v=6" defer />
    </>
  );
}
