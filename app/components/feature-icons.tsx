"use client";

/* Lucide icon for every registered site feature (registry `icon`
 * key -> component). Used by Feature Permissions rows, Settings
 * cards, the dashboard sidebar and Tools-page cards, so each part
 * has one small, recognisable icon everywhere (TV = TV icon,
 * Print Station = printer, Wallet = wallet, ...). A future feature
 * registered in lib/site-features.ts picks an icon key here. */

import {
  Award, BadgeCheck, Banknote, Bell, BookOpen, Bot, Calculator, CalendarDays,
  Camera, CircleUserRound, ClipboardCheck, ClipboardList, Coffee, Coins,
  ContactRound, CreditCard, Crop, FileArchive, FileCog, FilePen, FilePlus,
  FileSignature, FileSpreadsheet, FileText, FileType2, FileUser, Gamepad2,
  Globe, GraduationCap, Heart, HeartHandshake, History, Home, IdCard, Image, ImagePlus, Languages,
  LayoutDashboard, LayoutGrid, Palette, PenLine, PlugZap, Printer, QrCode,
  Receipt, ReceiptText, Rocket, Ruler, ScanText, ScreenShare, Settings, Settings2, Star,
  Share2, ShieldCheck, Smartphone, TrendingDown, Tv, UserCheck,
  UsersRound, Wallet, Zap, type LucideIcon,
} from "lucide-react";

export const FEATURE_ICONS: Record<string, LucideIcon> = {
  award: Award,
  "badge-check": BadgeCheck,
  banknote: Banknote,
  bell: Bell,
  "book-open": BookOpen,
  bot: Bot,
  calculator: Calculator,
  "calendar-days": CalendarDays,
  camera: Camera,
  "circle-user-round": CircleUserRound,
  "clipboard-check": ClipboardCheck,
  "clipboard-list": ClipboardList,
  coffee: Coffee,
  coins: Coins,
  "contact-round": ContactRound,
  "credit-card": CreditCard,
  crop: Crop,
  "file-archive": FileArchive,
  "file-cog": FileCog,
  "file-pen": FilePen,
  "file-plus": FilePlus,
  "file-signature": FileSignature,
  "file-spreadsheet": FileSpreadsheet,
  "file-text": FileText,
  "file-type-2": FileType2,
  "file-user": FileUser,
  "gamepad-2": Gamepad2,
  globe: Globe,
  "graduation-cap": GraduationCap,
  heart: Heart,
  history: History,
  home: Home,
  "heart-handshake": HeartHandshake,
  "id-card": IdCard,
  image: Image,
  "image-plus": ImagePlus,
  languages: Languages,
  "layout-dashboard": LayoutDashboard,
  "layout-grid": LayoutGrid,
  palette: Palette,
  "pen-line": PenLine,
  "plug-zap": PlugZap,
  printer: Printer,
  "qr-code": QrCode,
  receipt: Receipt,
  rocket: Rocket,
  star: Star,
  zap: Zap,
  "receipt-text": ReceiptText,
  ruler: Ruler,
  "scan-text": ScanText,
  "screen-share": ScreenShare,
  settings: Settings,
  "settings-2": Settings2,
  "share-2": Share2,
  "shield-check": ShieldCheck,
  smartphone: Smartphone,
  "trending-down": TrendingDown,
  tv: Tv,
  "user-check": UserCheck,
  "users-round": UsersRound,
  wallet: Wallet,
};

export function featureIcon(iconKey: string | undefined): LucideIcon {
  return (iconKey && FEATURE_ICONS[iconKey]) || ShieldCheck;
}
