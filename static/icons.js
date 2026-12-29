const paths = {
  menu:'M4 6h16M4 12h16M4 18h16',
  sliders:'M3 7h4m4 0h10M3 17h10m4 0h4M11 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0M17 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
  book:'M12 6C9 4 6 4 2 4v15c4 0 7 0 10 2 3-2 6-2 10-2V4c-4 0-7 0-10 2v15',
  flask:'M9 2h6M10 2v7L3.7 19a2 2 0 0 0 1.7 3h13.2a2 2 0 0 0 1.7-3L14 9V2M8 14h8',
  model:'M12 2l9 5v10l-9 5-9-5V7zM3 7l9 5 9-5m-9 5v10M7.5 4.5l9 5',
  left:'M20 12H4m7 7-7-7 7-7', right:'M4 12h16m-7 7 7-7-7-7', close:'M5 5l14 14M5 19 19 5',
  play:'M6 4v16l14-8z', reset:'M3 10a9 9 0 1 1 2 8M3 4v6h6',
  pulse:'M2 12h5l3-9 4 18 3-9h5', check:'M4 12l5 5L20 6',
  rotate:'M5 8C1 9 0 14 6 16s14 1 16-3c1-3-3-5-6-5M8 5 5 8l3 3M12 3v11',
  bag:'M4 7h16l1 14H3L4 7zM8 10V6a4 4 0 1 1 8 0v4',
  cart:'M2 3h3l3 13h11l3-10H6M10 20a1 1 0 1 1-2 0 1 1 0 1 1 2 0M19 20a1 1 0 1 1-2 0 1 1 0 1 1 2 0',
  card:'M4 5h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2ZM2 10h20M6 15h4',
  shield:'M12 2 3 6v5c0 5 4 9 9 11 5-2 9-6 9-11V6zM9.5 9a2.5 2.5 0 1 1 4 2q-1.5 1-1.5 2m0 3h.01',
  store:'M4 11v10h16V11M2 9l2-6h16l2 6c0 4-6 4-6 0 0 4-8 4-8 0 0 4-6 4-6 0ZM9 21v-6h6v6',
  stack:'M2 7l10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5',
  bolt:'M14 2 4 14h7l-1 8 10-12h-7z', info:'M12 8h.01M12 11v5M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0',
  database:'M3 6c0-5 18-5 18 0S3 11 3 6v12c0 5 18 5 18 0V6M3 12c0 5 18 5 18 0'
}
export function icon(name) {
  return `<svg viewBox="0 0 24 24" class="ico" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[name]}"/></svg>`
}
