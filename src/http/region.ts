const TERRITORIES: Array<[string, string[]]> = [
  ["North Shore", ["takapuna", "devonport", "albany", "birkenhead", "glenfield", "browns bay", "milford", "northcote", "greenhithe", "beach haven", "castor bay", "mairangi", "torbay", "long bay", "orewa", "whangaparaoa", "stanley bay"]],
  ["West Auckland", ["avondale", "rosebank", "henderson", "te atatu", "new lynn", "titirangi", "glen eden", "massey", "ranui", "blockhouse bay", "kumeu", "swanson"]],
  ["East Auckland", ["howick", "pakuranga", "botany", "half moon bay", "bucklands beach", "st heliers", "glendowie", "panmure", "glen innes", "cockle bay", "maraetai"]],
  ["South Auckland", ["manukau", "papakura", "manurewa", "otahuhu", "mangere", "onehunga", "papatoetoe", "takanini", "pukekohe", "waiuku", "drury"]],
  ["Central Auckland", ["ponsonby", "grey lynn", "parnell", "newmarket", "mt eden", "mount eden", "epsom", "remuera", "freemans bay", "herne bay", "kingsland", "sandringham", "mt albert", "mount albert", "three kings", "auckland cbd"]],
  ["Waikato", ["hamilton", "cambridge", "te awamutu", "ngaruawahia", "huntly"]],
  ["Northland", ["whangarei", "kerikeri", "paihia", "dargaville", "kaitaia"]],
];

/** Suggest a territory from suburb or place names in a site address. Blank if nothing matches. */
export function regionFromAddress(address: string): string {
  const hay = address.toLowerCase();
  for (const [name, words] of TERRITORIES) {
    if (words.some((word) => hay.includes(word))) return name;
  }
  return "";
}

export function mapsUrl(address: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address.trim())}`;
}
