const icons={
 leaf:'M4 19C1 7 11 4 21 3c0 12-4 18-14 16M2 22 16 8m-6 6 1-5m1 3 4-1',
 all:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
 trees:'M12 2 6 10h3l-5 7h16l-5-7h3z M12 17v5',
 hedges:'M6 17a4 4 0 0 1-1-8 7 7 0 0 1 14 0 4 4 0 0 1-1 8zM12 21v-9m0 4-3-3m3 1 3-3',
 plants:'M12 21v-8C3 14 3 6 3 6s9 0 9 7c0-11 9-10 9-10s0 10-9 10 M6 21h12',
 rocks:'m2 16 4-8 8-4 6 5 2 8-9 3zm4-8 6 4 8-3m-8 3 1 8',
 terrain:'m2 17 7-12 5 8 3-5 5 9zm5-8 3 1 1-2',
 diorama:'m2 8 10-5 10 5-10 5zm0 4 10 5 10-5M2 16l10 5 10-5',
 star:'m12 2 3 6.5 7 1-5 5 1.3 7-6.3-3.4-6.3 3.4 1.3-7-5-5 7-1z',
 folder:'M2 5h8l2 3h10v12H2z',
 search:'M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0M16 16l5 5',
 open:'M12 16V3m-5 5 5-5 5 5M3 14v6h18v-6',
 sort:'M3 6h12M3 12h8M3 18h4M18 8v12m-3-3 3 3 3-3'
};
export const icon=k=>'<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+(icons[k]??icons.folder)+'"/></svg>';
