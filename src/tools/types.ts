import type React from "react";

export type ToolId =
    | "uuid"
    | "password"
    | "crypto"
    | "certificates"
    | "base64"
    | "unicode"
    | "json"
    | "timestamp"
    | "qr"
    | "scanner"
    | "dns"
    | "hash"
    | "ua"
    | "tone-generator"
    | "noise"
    | "ruler"
    | "angle"
    | "level"
    | "spectrum"
    | "oui"
    | "cidr"
    | "currency"
    | "serial"
    | "webcam";

export type ToolModule = {
    default: React.ComponentType;
};

export type ToolDefinition = {
    id: ToolId;
    titleKey: string;
    descriptionKey: string;
    icon: React.ReactNode;
    loader: () => Promise<ToolModule>;
    fullBleed?: boolean;
};
