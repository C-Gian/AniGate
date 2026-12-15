import { Player } from "@/components/Player";
import { StatusPanel } from "@/components/StatusPanel";
import { resolvePlayback } from "@/server/playback";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ anilistId: string; episode: string }> };

const POSITIVE_INT = /^[1-9]\d*$/;

export default async function WatchPage({ params }: Props) {
  const { anilistId, episode } = await params;
  if (!POSITIVE_INT.test(anilistId) || !POSITIVE_INT.test(episode)) {
    return <StatusPanel title="Indirizzo non valido" message="Media o episodio non riconosciuti." />;
  }

  const playback = await resolvePlayback(Number(anilistId), Number(episode));
  if (!playback.ok) {
    return <StatusPanel title="Episodio non disponibile" message={playback.reason} />;
  }

  return (
    <section className="mx-auto w-full max-w-5xl px-4 py-6">
      <div className="mb-3 flex items-baseline justify-between text-sm">
        <h1 className="font-semibold">Episodio {episode}</h1>
        <span className="text-xs text-mute">sorgente: {playback.provider}</span>
      </div>
      <Player src={playback.src} subs={playback.subs} />
    </section>
  );
}
