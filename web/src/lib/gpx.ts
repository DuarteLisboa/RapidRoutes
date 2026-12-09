const escapeXml = (s: string) =>
  s.replace(/[<>&'"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' })[c]!);

/** Gera um ficheiro GPX 1.1 com um único track (compatível com Garmin, Wahoo, Strava, Komoot...). */
export function toGpx(name: string, coords: readonly (readonly number[])[]): string {
  const points = coords
    .map(([lng = 0, lat = 0, ele]) => {
      const eleTag = ele === undefined ? '' : `<ele>${ele.toFixed(1)}</ele>`;
      return `      <trkpt lat="${lat.toFixed(6)}" lon="${lng.toFixed(6)}">${eleTag}</trkpt>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="RapidRoutes" xmlns="http://www.topografix.com/GPX/1/1">
  <metadata><name>${escapeXml(name)}</name></metadata>
  <trk>
    <name>${escapeXml(name)}</name>
    <trkseg>
${points}
    </trkseg>
  </trk>
</gpx>
`;
}

export function gpxFile(filename: string, name: string, coords: readonly (readonly number[])[]): File {
  return new File([toGpx(name, coords)], filename, { type: 'application/gpx+xml' });
}

export function downloadFile(file: File) {
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  a.click();
  URL.revokeObjectURL(url);
}
