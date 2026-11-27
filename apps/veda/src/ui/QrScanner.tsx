// Phone camera QR scanner (expo-camera).
import React, { useEffect } from "react";
import { View } from "react-native";
import { CameraView, useCameraPermissions } from "expo-camera";
import { Banner, Button } from "./kit";

export function QrScanner({ onCode, height = 320 }: { onCode: (text: string) => void; height?: number }) {
  const [perm, request] = useCameraPermissions();
  useEffect(() => { if (perm && !perm.granted && perm.canAskAgain) request(); }, [perm?.granted]);
  if (!perm) return null;
  if (!perm.granted) return <Banner tone="warn" text="VEDA needs the camera to scan the QR codes." action={<Button small label="Allow camera" onPress={request} />} />;
  return (
    <View style={{ height, borderRadius: 16, overflow: "hidden", backgroundColor: "#000" }}>
      <CameraView style={{ flex: 1 }} facing="back" barcodeScannerSettings={{ barcodeTypes: ["qr"] }} onBarcodeScanned={({ data }) => onCode(data)} />
    </View>
  );
}
