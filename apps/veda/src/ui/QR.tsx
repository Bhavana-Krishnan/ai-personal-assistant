import React, { useMemo } from "react";
import { View } from "react-native";
import Svg, { Path, Rect } from "react-native-svg";
import QRCode from "qrcode";

/** A QR code drawn as one SVG path (black on white, with a quiet zone). */
export function QR({ value, size = 280 }: { value: string; size?: number }) {
  const { path, n } = useMemo(() => {
    const q = QRCode.create(value, { errorCorrectionLevel: "L" });
    const count = q.modules.size;
    let d = "";
    for (let r = 0; r < count; r++) for (let c = 0; c < count; c++) if (q.modules.get(r, c)) d += `M${c + 4} ${r + 4}h1v1h-1z`;
    return { path: d, n: count + 8 };
  }, [value]);
  return (
    <View accessibilityRole="image" accessibilityLabel="QR code" style={{ width: size, height: size, backgroundColor: "#fff", borderRadius: 12, overflow: "hidden" }}>
      <Svg width={size} height={size} viewBox={`0 0 ${n} ${n}`} shapeRendering="crispEdges">
        <Rect width={n} height={n} fill="#fff" />
        <Path d={path} fill="#000" />
      </Svg>
    </View>
  );
}
