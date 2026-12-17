import NotchUnlock from "@/components/NotchUnlock/NotchUnlock";

export const metadata = {
  title: "Vibe check / portfolio experiments",
};

/** the one page: the clear orb cover, hold the notch, the aura scan, then your aura orb */
export default function VibeCheckPage() {
  return <NotchUnlock scan={14} home={6} />;
}
