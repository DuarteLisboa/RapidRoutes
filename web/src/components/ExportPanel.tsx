import { useMemo } from 'react';
import { downloadFile, gpxFile } from '../lib/gpx';
import type { Coord3 } from '../types';

interface Props {
  filename: string;
  name: string;
  coordinates: Coord3[];
}

interface ImportGuide {
  app: string;
  url: string;
  steps: string;
}

const GUIDES: ImportGuide[] = [
  {
    app: 'Strava',
    url: 'https://www.strava.com/athlete/routes',
    steps: 'No site do Strava: Painel → As minhas rotas → Criar nova rota → botão de upload → escolhe o ficheiro GPX.',
  },
  {
    app: 'Garmin Connect',
    url: 'https://connect.garmin.com/modern/courses',
    steps:
      'Em connect.garmin.com: Treino e planeamento → Percursos → Importar → escolhe o GPX e guarda. Depois usa "Enviar para dispositivo" para o pôr no relógio ou ciclocomputador.',
  },
  {
    app: 'Komoot',
    url: 'https://www.komoot.com',
    steps: 'No site do Komoot: Planear → Importar ficheiro GPX.',
  },
  {
    app: 'Wahoo, Hammerhead e outros',
    url: '',
    steps: 'Exporta o GPX e importa-o na app do teu dispositivo.',
  },
];

export function ExportPanel({ filename, name, coordinates }: Props) {
  const file = useMemo(() => gpxFile(filename, name, coordinates), [filename, name, coordinates]);

  return (
    <div className="export">
      <button className="secondary" onClick={() => downloadFile(file)}>
        Exportar GPX
      </button>

      <details className="guides">
        <summary>Como abrir no Strava, Garmin ou Komoot</summary>
        <ul>
          {GUIDES.map((g) => (
            <li key={g.app}>
              <strong>
                {g.url ? (
                  <a href={g.url} target="_blank" rel="noreferrer">
                    {g.app} ↗
                  </a>
                ) : (
                  g.app
                )}
              </strong>
              <span>{g.steps}</span>
            </li>
          ))}
        </ul>
      </details>
    </div>
  );
}
