#!/bin/bash
# ─────────────────────────────────────────────────────────────────────
# Chinor (admin) — yangi versiya chiqarish (Windows + macOS yangilanishi)
#
# Ishlatish:
#   1) package.json dagi "version" ni oshiring (masalan 1.0.2 -> 1.0.3)
#   2) ./release.sh
#
# Windows (.exe + latest.yml) va macOS (.zip + latest-mac.yml) yig'iladi,
# fayllar ../chinor-bot/updates/admin/ ga ko'chiriladi va VPS'dagi bot
# papkasiga yuklanadi. Ilovalar feed'ni shu yerdan oladi:
#   https://kassa.chinorpos.com/updates/admin/
# (kassa feed'i /updates/ da — admin ALOHIDA /updates/admin/ prefiksida,
# shunda ikkala ilova yangilanishlari to'qnashmaydi.)
# ─────────────────────────────────────────────────────────────────────
set -e
cd "$(dirname "$0")"

VER=$(node -p "require('./package.json').version")

# ── ffmpeg: kameralar kompyuterning o'zidan ochilishi uchun ──────────────
# Ilova kamerani lokal tarmoqdan (RTSP) ffmpeg bilan o'qiydi — internet
# uzilsa ham ishlaydi. ffmpeg o'rnatuvchiga qo'shib yuboriladi (resources/
# ffmpeg/), shunda do'kondagi kompyuterga hech narsa alohida o'rnatilmaydi.
FFVER="b6.0"
for PLAT in win32-x64 darwin-arm64 darwin-x64; do
  EXE=ffmpeg; [ "${PLAT%%-*}" = "win32" ] && EXE=ffmpeg.exe
  DST="vendor/ffmpeg/$PLAT/$EXE"
  if [ ! -s "$DST" ]; then
    echo "▶ ffmpeg ($PLAT) yuklanmoqda..."
    mkdir -p "vendor/ffmpeg/$PLAT"
    curl -fL --retry 3 -o "$DST.gz" \
      "https://github.com/eugeneware/ffmpeg-static/releases/download/$FFVER/ffmpeg-$PLAT.gz"
    gunzip -f "$DST.gz"
    chmod +x "$DST"
  fi
done

echo "▶ v$VER — macOS build (.app + .zip) yig'ilmoqda..."
npx electron-builder --mac --publish never

# ── macOS: ad-hoc QAYTA IMZOLASH + zipni qayta yasash ────────────────────
# Imzo muhri (_CodeSignature) yo'q/buzuq bo'lsa Apple Silicon'da macOS ilovani
# ishga tushishi bilanoq o'ldiradi (SIGKILL) — "ochilmayapti" shundan.
# Elektron build imzosiz chiqishi mumkin, shuning uchun o'zimiz imzolaymiz.
# DIQQAT: zipni qayta yasagach latest-mac.yml dagi sha512/size ESKI zipniki
# bo'lib qoladi. electron-updater esa macOS'da yuklab olgan faylni AYNAN shu
# sha512 bilan solishtiradi — mos kelmasa yangilanishni rad etadi va ilova
# "yuklab olish ishlamayapti" holatida qoladi (31.10.2026 da aynan shu bo'ldi).
# Shuning uchun imzolangan zipning yangi sha512/size si yml ga yoziladi.
MACAPP=$(find dist -maxdepth 2 -name "Chinor.app" -type d | head -1)
if [ -n "$MACAPP" ]; then
  echo "▶ macOS ilovasi imzolanmoqda: $MACAPP"
  find "$MACAPP/Contents/Frameworks" -maxdepth 1 \
       \( -name "*.framework" -o -name "*.app" -o -name "*.dylib" \) -print0 2>/dev/null |
    while IFS= read -r -d '' f; do
      codesign --force --sign - --timestamp=none "$f" >/dev/null 2>&1 || true
    done
  codesign --force --deep --sign - --timestamp=none "$MACAPP"
  codesign -v "$MACAPP" || { echo "❌ imzo tekshiruvi o'tmadi"; exit 1; }
  echo "▶ Imzolangan ilovadan .zip qayta yasalmoqda..."
  rm -f "dist/Chinor-mac-$VER.zip"
  ( cd "$(dirname "$MACAPP")" && ditto -c -k --sequesterRsrc --keepParent \
      "$(basename "$MACAPP")" "$OLDPWD/dist/Chinor-mac-$VER.zip" )

  echo "▶ latest-mac.yml ga yangi sha512/size yozilmoqda..."
  ZIP="dist/Chinor-mac-$VER.zip"
  NEWSHA="$(openssl dgst -sha512 -binary "$ZIP" | openssl base64 -A)"
  NEWSIZE="$(stat -f%z "$ZIP")"
  python3 - "$NEWSHA" "$NEWSIZE" <<'PYEOF'
import re, sys
sha, size = sys.argv[1], sys.argv[2]
p = "dist/latest-mac.yml"
s = open(p).read()
s = re.sub(r"sha512: .*", "sha512: " + sha, s)
s = re.sub(r"size: \d+", "size: " + size, s)
open(p, "w").write(s)
print("   ✓ sha512 va size yangilandi")
PYEOF
else
  echo "⚠ dist ichida Chinor.app topilmadi — imzolash o'tkazib yuborildi!"
fi

echo "▶ v$VER — Windows installer yig'ilmoqda..."
npx electron-builder --win --x64 --publish never

UP="../chinor-bot/updates/admin"
mkdir -p "$UP"
echo "▶ Yangilanish fayllari $UP ga ko'chirilmoqda..."
# Windows
cp -f dist/latest.yml "$UP"/
cp -f dist/Chinor-Setup-"$VER".exe "$UP"/
cp -f dist/Chinor-Setup-"$VER".exe.blockmap "$UP"/ 2>/dev/null || true
# macOS
cp -f dist/latest-mac.yml "$UP"/
cp -f dist/Chinor-mac-"$VER".zip "$UP"/

# Feed'ni BOT tarqatadi (/updates/admin/). Bot 2026-10-22 dan beri
# ofisdagi WINDOWS serverda ishlaydi (Tailscale orqali) — ilgari bu yerda
# eski DigitalOcean VPS manzili turardi va yangi versiya feed'ga
# umuman yetib bormasdi.
HOST="${CHINOR_SSH:-chino@100.124.35.18}"
REMOTE="C:/chinor/chinor-bot/updates/admin"
echo "▶ Serverga yuklanmoqda ($HOST:$REMOTE)..."
# TARTIB MUHIM: avval katta fayllar vaqtinchalik ".part" nomi bilan (server
# .part ni bermaydi), keyin nomi almashtiriladi, ENG OXIRIDA latest*.yml.
# Aks holda ilovalar "yangi versiya bor" ni ko'rib chala/yo'q faylni oladi,
# Cloudflare esa o'sha javobni soatlab keshlab qo'yadi (30.11.2026).
up() {  # up <lokal fayl> — .part bilan yuklab, serverda nomini almashtiradi
  local n; n=$(basename "$1")
  scp -q "$1" "$HOST:$REMOTE/$n.part" &&
    ssh "$HOST" "Move-Item -Force '$REMOTE/$n.part' '$REMOTE/$n'"
}
if up "$UP"/Chinor-Setup-"$VER".exe && up "$UP"/Chinor-mac-"$VER".zip &&
   up "$UP"/latest.yml && up "$UP"/latest-mac.yml; then
  echo "✅ Feed yangilandi."
  echo -n "   serverdagi versiya: "
  curl -s "${CHINOR_API:-https://kassa.chinorpos.com}/updates/admin/latest-mac.yml" | head -1
else
  echo "⚠ Serverga yuklab bo'lmadi — latest*.yml ESKI holicha qoldi (ilovalar buzilmaydi)."
  echo "  Qayta: ./release.sh oxirgi qadamini takrorlang yoki fayllarni .part bilan yuklang."
fi

echo ""
echo "✅ Tayyor! Chinor (admin) v$VER chiqarildi."
echo "   Ilovalar 30 daqiqada bir tekshiradi (yoki qayta ochilganda)."
