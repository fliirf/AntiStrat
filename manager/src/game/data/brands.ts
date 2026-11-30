// Sponsor brands (real names, as chosen for this personal project). Deal values in the game are
// generated from team reputation and are not real contract figures. Region "all" brands can approach
// any club; regional brands only approach clubs in that league.
import type { RegionId } from "../types";

export interface Brand { name: string; category: string; region: RegionId | "all" }

export const BRANDS: Brand[] = [
  { name: "Red Bull", category: "Minuman energi", region: "all" },
  { name: "Monster Energy", category: "Minuman energi", region: "all" },
  { name: "Logitech G", category: "Periferal gaming", region: "all" },
  { name: "Razer", category: "Periferal gaming", region: "all" },
  { name: "HyperX", category: "Headset & periferal", region: "all" },
  { name: "SteelSeries", category: "Periferal gaming", region: "all" },
  { name: "Secretlab", category: "Kursi gaming", region: "all" },
  { name: "Intel", category: "Prosesor", region: "all" },
  { name: "AMD", category: "Prosesor & GPU", region: "all" },
  { name: "NVIDIA", category: "GPU", region: "all" },
  { name: "Mastercard", category: "Pembayaran", region: "all" },
  { name: "Samsung", category: "Elektronik", region: "all" },
  { name: "BenQ ZOWIE", category: "Monitor", region: "all" },
  { name: "Alienware", category: "Laptop & PC", region: "all" },
  { name: "DHL", category: "Logistik", region: "all" },
  { name: "Coca-Cola", category: "Minuman", region: "all" },
  { name: "Telkomsel", category: "Telekomunikasi", region: "pacific" },
  { name: "Tokopedia", category: "E-commerce", region: "pacific" },
  { name: "Shopee", category: "E-commerce", region: "pacific" },
  { name: "Grab", category: "Super app", region: "pacific" },
  { name: "SK Telecom", category: "Telekomunikasi", region: "pacific" },
  { name: "Nissin", category: "Makanan", region: "pacific" },
  { name: "BMW", category: "Otomotif", region: "emea" },
  { name: "Mercedes-Benz", category: "Otomotif", region: "emea" },
  { name: "Vodafone", category: "Telekomunikasi", region: "emea" },
  { name: "Puma", category: "Fashion", region: "emea" },
  { name: "Verizon", category: "Telekomunikasi", region: "americas" },
  { name: "State Farm", category: "Asuransi", region: "americas" },
  { name: "Mountain Dew", category: "Minuman", region: "americas" },
  { name: "Nike", category: "Fashion", region: "americas" },
  { name: "Mercado Libre", category: "E-commerce", region: "americas" },
  { name: "Lenovo Legion", category: "Laptop & PC", region: "china" },
  { name: "OPPO", category: "Smartphone", region: "china" },
  { name: "Li-Ning", category: "Fashion", region: "china" },
  { name: "JD.com", category: "E-commerce", region: "china" },
];

export const brandsFor = (region: RegionId) => BRANDS.filter((b) => b.region === "all" || b.region === region);
