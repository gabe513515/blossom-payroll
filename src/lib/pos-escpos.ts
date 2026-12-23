import {
  buildEscPosReceipt,
  buildThermalReceiptHtml,
  ESC_POS_CASH_DRAWER_KICK,
  type ReceiptSaleData,
  type ReceiptStoreHeader,
} from "./pos-receipt";

type SerialPortLike = {
  open: (options: { baudRate: number }) => Promise<void>;
  close: () => Promise<void>;
  writable?: {
    getWriter: () => {
      write: (data: Uint8Array) => Promise<void>;
      releaseLock: () => void;
    };
  };
};

type SerialNavigatorLike = {
  requestPort: () => Promise<SerialPortLike>;
};

type UsbEndpointLike = {
  direction: string;
  endpointNumber: number;
};

type UsbInterfaceLike = {
  interfaceNumber: number;
  alternate?: { endpoints?: UsbEndpointLike[] };
};

type UsbDeviceLike = {
  open: () => Promise<void>;
  close: () => Promise<void>;
  selectConfiguration: (configurationValue: number) => Promise<void>;
  claimInterface: (interfaceNumber: number) => Promise<void>;
  transferOut: (endpointNumber: number, data: Uint8Array) => Promise<unknown>;
  configuration?: { interfaces?: UsbInterfaceLike[] } | null;
};

type UsbNavigatorLike = {
  requestDevice: (options: { filters: Array<{ classCode?: number }> }) => Promise<UsbDeviceLike>;
};

function getSerial(): SerialNavigatorLike | null {
  if (typeof navigator === "undefined") return null;
  const serial = (navigator as unknown as { serial?: SerialNavigatorLike }).serial;
  return serial && typeof serial.requestPort === "function" ? serial : null;
}

function getUsb(): UsbNavigatorLike | null {
  if (typeof navigator === "undefined") return null;
  const usb = (navigator as unknown as { usb?: UsbNavigatorLike }).usb;
  return usb && typeof usb.requestDevice === "function" ? usb : null;
}

export function supportsWebSerial(): boolean {
  return getSerial() !== null;
}

export function supportsWebUsb(): boolean {
  return getUsb() !== null;
}

export function supportsDirectEscPos(): boolean {
  return supportsWebSerial() || supportsWebUsb();
}

export async function sendEscPosBytes(
  bytes: Uint8Array,
  transport: "auto" | "serial" | "usb" = "auto",
): Promise<{ ok: boolean; transport: "serial" | "usb" | "unsupported"; message: string }> {
  const serial = transport === "usb" ? null : getSerial();
  if (serial) {
    let port: SerialPortLike | null = null;
    try {
      port = await serial.requestPort();
      await port.open({ baudRate: 9600 });
      const writer = port.writable?.getWriter();
      if (!writer) {
        return { ok: false, transport: "serial", message: "Selected serial printer is not writable." };
      }
      try {
        await writer.write(bytes);
      } finally {
        writer.releaseLock();
      }
      return { ok: true, transport: "serial", message: "Sent ESC/POS command over WebSerial." };
    } catch (error) {
      return {
        ok: false,
        transport: "serial",
        message: error instanceof Error ? error.message : "Could not send to WebSerial printer.",
      };
    } finally {
      if (port) {
        await port.close().catch(() => undefined);
      }
    }
  }

  const usb = transport === "serial" ? null : getUsb();
  if (usb) {
    let device: UsbDeviceLike | null = null;
    try {
      device = await usb.requestDevice({ filters: [{ classCode: 7 }] });
      await device.open();
      if (!device.configuration) {
        await device.selectConfiguration(1);
      }
      const iface = device.configuration?.interfaces?.[0];
      const interfaceNumber = iface?.interfaceNumber ?? 0;
      await device.claimInterface(interfaceNumber);
      const outEndpoint =
        iface?.alternate?.endpoints?.find((ep) => ep.direction === "out")?.endpointNumber ?? 1;
      await device.transferOut(outEndpoint, bytes);
      return { ok: true, transport: "usb", message: "Sent ESC/POS command over WebUSB." };
    } catch (error) {
      return {
        ok: false,
        transport: "usb",
        message: error instanceof Error ? error.message : "Could not send to WebUSB printer.",
      };
    } finally {
      if (device) {
        await device.close().catch(() => undefined);
      }
    }
  }

  return {
    ok: false,
    transport: "unsupported",
    message:
      "Direct ESC/POS requires WebSerial or WebUSB (Chrome or Edge on desktop). Use the 80mm/58mm thermal print window instead.",
  };
}

export function printThermalHtmlWindow(html: string): boolean {
  if (typeof window === "undefined" || typeof document === "undefined") return false;
  const popup = window.open("", "_blank", "width=420,height=680");
  if (popup) {
    popup.document.open();
    popup.document.write(html);
    popup.document.close();
    popup.focus();
    setTimeout(() => {
      try {
        popup.print();
      } catch {
        // Ignore browser print cancellation
      }
    }, 120);
    return true;
  }

  // Fallback to hidden iframe if popups are blocked
  const frame = document.createElement("iframe");
  frame.style.position = "fixed";
  frame.style.right = "0";
  frame.style.bottom = "0";
  frame.style.width = "0";
  frame.style.height = "0";
  frame.style.border = "0";
  document.body.appendChild(frame);
  const frameDoc = frame.contentDocument;
  if (!frameDoc || !frame.contentWindow) {
    document.body.removeChild(frame);
    return false;
  }
  frameDoc.open();
  frameDoc.write(html);
  frameDoc.close();
  frame.contentWindow.focus();
  setTimeout(() => {
    try {
      frame.contentWindow?.print();
    } finally {
      setTimeout(() => {
        if (frame.parentNode) frame.parentNode.removeChild(frame);
      }, 500);
    }
  }, 120);
  return true;
}

export async function printPosReceipt(
  sale: ReceiptSaleData,
  header: ReceiptStoreHeader,
  options?: { openCashDrawer?: boolean; preferDirectEscPos?: boolean },
): Promise<{ method: "serial" | "usb" | "print_window"; message: string }> {
  if (options?.preferDirectEscPos && supportsDirectEscPos()) {
    const bytes = buildEscPosReceipt(sale, header, {
      openCashDrawer: options.openCashDrawer,
      cutPaper: true,
    });
    const direct = await sendEscPosBytes(bytes);
    if (direct.ok && (direct.transport === "serial" || direct.transport === "usb")) {
      return {
        method: direct.transport,
        message: options.openCashDrawer
          ? "Thermal receipt printed and cash drawer pulse sent."
          : "Thermal receipt sent directly to ESC/POS printer.",
      };
    }
  }

  const html = buildThermalReceiptHtml(sale, header);
  const opened = printThermalHtmlWindow(html);
  return {
    method: "print_window",
    message: opened
      ? `Opened ${header.paperWidth ?? "80mm"} thermal receipt print view.`
      : "Could not open print view. Allow popups or print from your browser.",
  };
}

export async function triggerCashDrawerKick(): Promise<{
  ok: boolean;
  transport: "serial" | "usb" | "unsupported";
  message: string;
}> {
  const result = await sendEscPosBytes(ESC_POS_CASH_DRAWER_KICK);
  if (result.ok) {
    return { ...result, message: "Cash drawer kick pulse sent (ESC p 0 25 250)." };
  }
  if (result.transport === "unsupported") {
    return {
      ...result,
      message:
        "Direct cash drawer kick requires Chrome/Edge desktop with a WebSerial/WebUSB thermal printer. On other browsers, configure your OS thermal printer driver to kick the drawer on receipt print.",
    };
  }
  return result;
}
