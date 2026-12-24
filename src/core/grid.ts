/** 塗りつぶしのマス。地図(Webメルカトル)をズーム23相当に分けたもの(日本付近で約4m四方) */
export const CELL_Z = 23;
export const N = 2 ** CELL_Z;
const EARTH = 40075016.686;
export const cellX = (lng: number) => ((lng + 180) / 360) * N;
export const cellY = (lat: number) => {
  const s = Math.sin((lat * Math.PI) / 180);
  return (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * N;
};
export const latOfY = (y: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / N))) * 180) / Math.PI;
/** その緯度での1マスの一辺(m) */
export const cellMeters = (lat: number) => (EARTH * Math.cos((lat * Math.PI) / 180)) / N;
