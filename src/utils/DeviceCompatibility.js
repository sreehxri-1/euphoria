/**
 * Device & AR Capability Detection + Mobile GPU Quality Selection
 */

export async function detectCapabilities() {
  const ua = navigator.userAgent || "";
  const isIOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const isAndroid = /Android/i.test(ua);
  const isMobile = isIOS || isAndroid || navigator.maxTouchPoints > 1 || window.innerWidth < 768;

  let webxrAR = false;
  if ("xr" in navigator && navigator.xr && typeof navigator.xr.isSessionSupported === "function") {
    try {
      webxrAR = await navigator.xr.isSessionSupported("immersive-ar");
    } catch {
      webxrAR = false;
    }
  }

  const hasCamera = !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
  const anchorEl = document.createElement("a");
  const supportsQuickLook = isIOS && typeof anchorEl.relList?.supports === "function" && anchorEl.relList.supports("ar");

  const mem = navigator.deviceMemory || (isMobile ? 4 : 8);
  const cores = navigator.hardwareConcurrency || (isMobile ? 4 : 8);
  const lowEndMobile = isMobile && (mem <= 3 || cores <= 4);

  return {
    isIOS,
    isAndroid,
    isMobile,
    webxrAR,
    supportsQuickLook,
    hasCamera,
    recommendedQuality: lowEndMobile ? "mobile" : (isMobile ? "balanced" : "high"),
  };
}
