import { useId } from 'react';
import type { ProductArt as ArtKind } from '@coffee-grounds/shared';

interface ProductArtProps {
  kind: ArtKind;
  className?: string | undefined;
  hero?: boolean;
}

// Original vector illustrations for the first visual sample, not product photos.
export function ProductArt({ kind, className, hero = false }: ProductArtProps) {
  const id = useId().replaceAll(':', '');
  const isCold = kind === 'iced' || kind === 'tonic' || kind === 'lemonade';

  return (
    <svg viewBox="0 0 240 210" className={className} aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={`${id}-cup`} x1="0" x2="1"><stop stopColor="#e9e0ca" /><stop offset="0.5" stopColor="#fffcf3" /><stop offset="1" stopColor="#e5d9bf" /></linearGradient>
        <linearGradient id={`${id}-coffee`} x2="0.2" y2="1"><stop stopColor="#573523" /><stop offset="1" stopColor="#b27a4c" /></linearGradient>
        <linearGradient id={`${id}-cold`} x2="0" y2="1"><stop stopColor={kind === 'lemonade' ? '#b75265' : '#573b29'} /><stop offset="1" stopColor={kind === 'tonic' ? '#d0b17d' : kind === 'lemonade' ? '#e5b6af' : '#ead6b5'} /></linearGradient>
      </defs>
      <ellipse cx="122" cy="183" rx="73" ry="12" fill="#263a2e" opacity="0.10" />
      {kind === 'cup' && (
        <g transform={hero ? 'rotate(-9 120 105)' : 'rotate(-5 120 105)'}>
          <ellipse cx="118" cy="177" rx="73" ry="12" fill="#e1d9c7" />
          <ellipse cx="118" cy="173" rx="66" ry="9" fill="#faf4e5" />
          <path d="M168 82h12c32 0 30 54 0 54h-13" fill="none" stroke="#e6dcc5" strokeWidth="17" />
          <path d="M55 72h119l-8 72c-5 39-97 39-103 0z" fill={`url(#${id}-cup)`} />
          <ellipse cx="114.5" cy="73" rx="60" ry="20" fill="#fffaee" />
          <ellipse cx="114.5" cy="74" rx="51" ry="14.5" fill={`url(#${id}-coffee)`} />
          <path d="M114 84c-28-7-28-20-13-19 8 0 12 7 13 9 2-8 10-12 17-9 15 7-7 15-17 19" fill="#f4dec0" />
          <text x="115" y="116" textAnchor="middle" fill="#345e47" fontFamily="Georgia, serif" fontSize="14">Coffee</text>
          <text x="115" y="132" textAnchor="middle" fill="#345e47" fontFamily="Georgia, serif" fontSize="14">Grounds</text>
          {hero && <g fill="none" stroke="#82977a" strokeWidth="3" strokeLinecap="round" opacity="0.55"><path d="M95 44c-13-12 9-13 0-26" /><path d="M120 38c-13-12 9-13 0-26" /></g>}
        </g>
      )}
      {isCold && (
        <g>
          <path d="M82 40h83l-10 130c-1 16-62 16-63 0z" fill={`url(#${id}-cold)`} stroke="#ebdfc9" strokeWidth="4" />
          <ellipse cx="123" cy="41" rx="41" ry="9" fill="#e6d9ba" />
          <path d="M132 25l12-16h20" fill="none" stroke="#345e47" strokeWidth="6" strokeLinecap="round" />
          <path d="M132 25l-11 116" stroke="#345e47" strokeWidth="6" />
          <g fill="#fff9eb" opacity="0.42"><rect x="94" y="54" width="22" height="21" rx="5" transform="rotate(12 105 64)" /><rect x="127" y="72" width="22" height="21" rx="5" transform="rotate(-17 138 82)" /><rect x="100" y="101" width="22" height="21" rx="5" /></g>
          <rect x="89" y="126" width="69" height="32" rx="3" fill="#f8f3e6" opacity="0.95" />
          <text x="124" y="145" textAnchor="middle" fill="#345e47" fontFamily="Georgia, serif" fontSize="10">Coffee Grounds</text>
          {kind !== 'iced' && <g><circle cx="161" cy="66" r="23" fill={kind === 'tonic' ? '#d6933e' : '#e3ba55'} /><circle cx="161" cy="66" r="18" fill="#f5d88b" /><path d="M161 48v36m-18-18h36m-31-13 26 26m0-26-26 26" stroke="#fff1c4" strokeWidth="2" /></g>}
        </g>
      )}
      {kind === 'croissant' && (
        <g transform="rotate(-10 120 110)">
          <ellipse cx="120" cy="160" rx="91" ry="21" fill="#f8f0df" />
          <path d="M35 137c-6-28 20-73 85-76 55-4 93 38 87 71-22 21-36-9-47-17-27-20-51-18-78 4-17 20-29 35-47 18" fill="#d39449" />
          <path d="m77 74 17 51m14-63 10 51m22-49-6 48m30-41-16 46" stroke="#a4672e" strokeWidth="6" strokeLinecap="round" />
          <path d="M47 116c8-17 15-23 22-28m103 0 18 25" fill="none" stroke="#e9b96d" strokeWidth="8" strokeLinecap="round" />
        </g>
      )}
      {kind === 'cake' && (
        <g><ellipse cx="121" cy="169" rx="89" ry="21" fill="#f8f0df" /><path d="m56 93 105-31 32 74-137 20z" fill="#edd6a9" /><path d="m56 93 105-31 32 28-137 30z" fill="#fff2d6" /><path d="M56 141 193 115v23L56 162z" fill="#bc8a55" /><path d="m63 108 114-26" stroke="#fff9eb" strokeWidth="4" opacity="0.8" /><circle cx="145" cy="80" r="10" fill="#ae4753" /><circle cx="161" cy="84" r="9" fill="#7e364a" /><path d="m145 70 5-8 7 10" fill="#638154" /></g>
      )}
      {kind === 'brownie' && (
        <g><ellipse cx="120" cy="167" rx="88" ry="21" fill="#f8f0df" /><path d="m57 95 81-35 53 33-74 42z" fill="#6b402c" /><path d="m57 95 60 40v36l-60-41z" fill="#492e25" /><path d="m117 135 74-42v39l-74 39z" fill="#583325" /><path d="m70 97 22 2 12-21m18 30 11-17 22 4m-44 21-3 9" fill="none" stroke="#9f7150" strokeWidth="4" /><g fill="#caa27b"><circle cx="105" cy="86" r="2" /><circle cx="160" cy="99" r="2" /><circle cx="120" cy="118" r="2" /></g></g>
      )}
    </svg>
  );
}
