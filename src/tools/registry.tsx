import React from "react";
import BarChartIcon from "@mui/icons-material/BarChart";
import CurrencyExchangeIcon from "@mui/icons-material/CurrencyExchange";
import DataObjectIcon from "@mui/icons-material/DataObject";
import DnsOutlinedIcon from "@mui/icons-material/DnsOutlined";
import FingerprintIcon from "@mui/icons-material/Fingerprint";
import GpsFixedIcon from "@mui/icons-material/GpsFixed";
import GraphicEqIcon from "@mui/icons-material/GraphicEq";
import KeyIcon from "@mui/icons-material/Key";
import VpnKeyOutlinedIcon from "@mui/icons-material/VpnKeyOutlined";
import WorkspacePremiumOutlinedIcon from "@mui/icons-material/WorkspacePremiumOutlined";
import LanIcon from "@mui/icons-material/Lan";
import MenuBookOutlinedIcon from "@mui/icons-material/MenuBookOutlined";
import QrCodeIcon from "@mui/icons-material/QrCode";
import QrCodeScannerIcon from "@mui/icons-material/QrCodeScanner";
import SearchIcon from "@mui/icons-material/Search";
import SettingsEthernetIcon from "@mui/icons-material/SettingsEthernet";
import StraightenIcon from "@mui/icons-material/Straighten";
import TagIcon from "@mui/icons-material/Tag";
import TerminalIcon from "@mui/icons-material/Terminal";
import TextFieldsIcon from "@mui/icons-material/TextFields";
import TimerIcon from "@mui/icons-material/Timer";
import VideocamIcon from "@mui/icons-material/Videocam";
import SvgIcon from "@mui/material/SvgIcon";
import type {ToolDefinition, ToolId} from "./types";

export const tools: ToolDefinition[] = [
    {
        id: "uuid",
        titleKey: "tools.uuid.title",
        descriptionKey: "tools.uuid.description",
        icon: <TagIcon/>,
        loader: () => import("./uuid/UuidTool")
    },
    {
        id: "password",
        titleKey: "tools.password.title",
        descriptionKey: "tools.password.description",
        icon: <KeyIcon/>,
        loader: () => import("./password/PasswordTool")
    },
    {
        id: "crypto",
        titleKey: "tools.crypto.title",
        descriptionKey: "tools.crypto.description",
        icon: <VpnKeyOutlinedIcon/>,
        loader: () => import("./crypto/CryptoTool")
    },
    {
        id: "certificates",
        titleKey: "tools.certificates.title",
        descriptionKey: "tools.certificates.description",
        icon: <WorkspacePremiumOutlinedIcon/>,
        loader: () => import("./certificates/CertificatesTool")
    },
    {
        id: "base64",
        titleKey: "tools.base64.title",
        descriptionKey: "tools.base64.description",
        icon: <TextFieldsIcon/>,
        loader: () => import("./base64/Base64Tool")
    },
    {
        id: "unicode",
        titleKey: "tools.unicode.title",
        descriptionKey: "tools.unicode.description",
        icon: <MenuBookOutlinedIcon/>,
        loader: () => import("./unicode/UnicodeTool")
    },
    {
        id: "json",
        titleKey: "tools.json.title",
        descriptionKey: "tools.json.description",
        icon: <DataObjectIcon/>,
        loader: () => import("./json/JsonTool")
    },
    {
        id: "timestamp",
        titleKey: "tools.timestamp.title",
        descriptionKey: "tools.timestamp.description",
        icon: <TimerIcon/>,
        loader: () => import("./timestamp/TimestampTool")
    },
    {
        id: "qr",
        titleKey: "tools.qr.title",
        descriptionKey: "tools.qr.description",
        icon: <QrCodeIcon/>,
        loader: () => import("./qr/QrTool")
    },
    {
        id: "scanner",
        titleKey: "tools.scanner.title",
        descriptionKey: "tools.scanner.description",
        icon: <QrCodeScannerIcon/>,
        loader: () => import("./scanner/ScannerTool")
    },
    {
        id: "dns",
        titleKey: "tools.dns.title",
        descriptionKey: "tools.dns.description",
        icon: <DnsOutlinedIcon/>,
        loader: () => import("./dns/DnsTool")
    },
    {
        id: "hash",
        titleKey: "tools.hash.title",
        descriptionKey: "tools.hash.description",
        icon: <FingerprintIcon/>,
        loader: () => import("./hash/HashTool")
    },
    {
        id: "ua",
        titleKey: "tools.ua.title",
        descriptionKey: "tools.ua.description",
        icon: <SearchIcon/>,
        loader: () => import("./ua/UserAgentTool")
    },
    {
        id: "tone-generator",
        titleKey: "tools.toneGenerator.title",
        descriptionKey: "tools.toneGenerator.description",
        icon: (
            <SvgIcon>
                <path d="M2 12c1.5 0 2.5-6 5-6s3.5 6 5 6 2.5 6 5 6 3.5-6 5-6"
                      fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round"/>
            </SvgIcon>
        ),
        loader: () => import("./tone-generator/ToneGeneratorTool")
    },
    {
        id: "noise",
        titleKey: "tools.noise.title",
        descriptionKey: "tools.noise.description",
        icon: <GraphicEqIcon/>,
        loader: () => import("./noise/NoiseTool")
    },
    {
        id: "ruler",
        titleKey: "tools.ruler.title",
        descriptionKey: "tools.ruler.description",
        icon: <StraightenIcon/>,
        loader: () => import("./ruler/RulerTool"),
        fullBleed: true
    },
    {
        id: "angle",
        titleKey: "tools.angle.title",
        descriptionKey: "tools.angle.description",
        icon: (
            <SvgIcon>
                <path d="M18 4 4 19h16M10.8 12a9.8 9.8 0 0 1 3.2 7"
                      fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"/>
            </SvgIcon>
        ),
        loader: () => import("./angle/AngleTool"),
        fullBleed: true
    },
    {
        id: "level",
        titleKey: "tools.level.title",
        descriptionKey: "tools.level.description",
        icon: <GpsFixedIcon/>,
        loader: () => import("./level/LevelTool")
    },
    {
        id: "spectrum",
        titleKey: "tools.spectrum.title",
        descriptionKey: "tools.spectrum.description",
        icon: <BarChartIcon/>,
        loader: () => import("./spectrum/SpectrumTool"),
        fullBleed: true
    },
    {
        id: "oui",
        titleKey: "tools.oui.title",
        descriptionKey: "tools.oui.description",
        icon: <SettingsEthernetIcon/>,
        loader: () => import("./oui/OuiTool")
    },
    {
        id: "cidr",
        titleKey: "tools.cidr.title",
        descriptionKey: "tools.cidr.description",
        icon: <LanIcon/>,
        loader: () => import("./cidr/CidrTool")
    },
    {
        id: "currency",
        titleKey: "tools.currency.title",
        descriptionKey: "tools.currency.description",
        icon: <CurrencyExchangeIcon/>,
        loader: () => import("./currency/CurrencyTool")
    },
    {
        id: "serial",
        titleKey: "tools.serial.title",
        descriptionKey: "tools.serial.description",
        icon: <TerminalIcon/>,
        loader: () => import("./serial/SerialTool")
    },
    {
        id: "webcam",
        titleKey: "tools.webcam.title",
        descriptionKey: "tools.webcam.description",
        icon: <VideocamIcon/>,
        loader: () => import("./webcam/WebcamTool"),
        fullBleed: true
    }
];

export const findTool = (toolId: ToolId | "home") => tools.find(tool => tool.id === toolId);
