/**
 * Курсор прицілу за адресатом (Deai 0.42, доводка): форма піна стартового адресата, кінчик — у точці кліку.
 * Id аудиторій: `local` — агент (марка Deai), `project` — команда (бульбашка з «+»). Марка агента будується зі сталих
 * логотипа піна, а не копією контуру. Запасний курсор — `crosshair`.
 */
import { LOGO_OUTLINE, LOGO_WINDOW } from './logo-pin.js';

export const AIM_TEAM_SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><path d="M1.75 22.25V12A10.25 10.25 0 1 1 12 22.25Z" fill="#181818" stroke="#FDFDFD" stroke-width="1.5" stroke-linejoin="round"/><path d="M12 8.25v7.5M8.25 12h7.5" stroke="#FDFDFD" stroke-width="1.6" stroke-linecap="round"/></svg>';

const agentSvg = () => '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><g transform="translate(1.25 1.25) scale(0.07597)">'
  + `<path d="${LOGO_OUTLINE}" fill="#181818" stroke="#FDFDFD" stroke-width="19.74" stroke-linejoin="round" paint-order="stroke"/>`
  + `<path d="${LOGO_WINDOW}" fill="#FDFDFD"/></g></svg>`;

/** Гарячі точки (кінчик піна) у пікселях курсора 24×24. */
export const AIM_HOT = { project: [2, 22], local: [7, 23] };

export function aimCursorSvg(aud) {
  return aud === 'project' ? AIM_TEAM_SVG : aud === 'local' ? agentSvg() : '';
}

export function aimCursorCss(aud) {
  const svg = aimCursorSvg(aud);
  if (!svg) return 'crosshair';
  const [x, y] = AIM_HOT[aud];
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}") ${x} ${y}, crosshair`;
}
