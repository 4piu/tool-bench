import React from "react";
import {UAParser} from "ua-parser-js";
import {Alert, Box, Button, Paper, Stack, Tab, Table, TableBody, TableCell, TableContainer, TableHead, Typography, TableRow, Tabs, TextField} from "@mui/material";
import {useTranslation} from "react-i18next";
import {copyText} from "../shared/browser";
import {CopyButton, ToolSurface} from "../shared/ToolScaffold";

const uaExamples = [
    {browser: "Chrome", os: "Windows", value: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36"},
    {browser: "Firefox", os: "Windows", value: "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:127.0) Gecko/20100101 Firefox/127.0"},
    {browser: "Safari", os: "macOS", value: "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15"},
    {browser: "Edge", os: "Windows", value: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36 Edg/126.0"},
    {browser: "Chrome", os: "Android", value: "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36"},
    {browser: "Safari", os: "iOS", value: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1"},
    {browser: "Googlebot", os: "-", value: "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)"}
];

const Details = ({rows}: {rows: string[][]}) => (
    <Paper component="dl" variant="outlined" sx={{m: 0}}>
        {rows.map(([label, value]) => (
            <Box key={label} sx={{display: "grid", gridTemplateColumns: {xs: "1fr", sm: "minmax(160px, 30%) 1fr"},
                gap: {xs: 0.25, sm: 2}, px: 1.5, py: 1, overflowWrap: "anywhere",
                "& + &": {borderTop: 1, borderColor: "divider"}}}>
                <Typography component="dt" variant="body2" color="textSecondary">{label}</Typography>
                <Typography component="dd" variant="body2" sx={{m: 0}}><bdi>{value}</bdi></Typography>
            </Box>
        ))}
    </Paper>
);

const UserAgentTool = () => {
    const {t} = useTranslation();
    const [tab, setTab] = React.useState("mine");
    const [customUa, setCustomUa] = React.useState("");

    const navigatorRows = () => {
        const nav = navigator as Navigator & {
            deviceMemory?: number;
            userAgentData?: unknown;
        };
        return [
            [t("ua.field.userAgent"), nav.userAgent],
            [t("ua.field.platform"), nav.platform],
            [t("ua.field.language"), nav.language],
            [t("ua.field.languages"), nav.languages?.join(", ") ?? ""],
            [t("ua.field.cookiesEnabled"), String(nav.cookieEnabled)],
            [t("ua.field.online"), String(nav.onLine)],
            [t("ua.field.hardwareConcurrency"), String(nav.hardwareConcurrency ?? "")],
            [t("ua.field.deviceMemory"), nav.deviceMemory ? `${nav.deviceMemory} GB` : t("ua.unavailable")],
            [t("ua.field.maxTouchPoints"), String(nav.maxTouchPoints ?? "")],
            [t("ua.field.doNotTrack"), nav.doNotTrack ?? t("ua.unavailable")],
            [t("ua.field.clientHints"), nav.userAgentData ? JSON.stringify(nav.userAgentData) : t("ua.unavailable")]
        ];
    };

    const parsedRows = (result: UAParser.IResult): [string, string][] => [
        [t("ua.field.browser"), [result.browser.name, result.browser.version].filter(Boolean).join(" ") || t("ua.unknown")],
        [t("ua.field.browserType"), result.browser.type ?? t("ua.field.browserTypeDefault")],
        [t("ua.field.engine"), [result.engine.name, result.engine.version].filter(Boolean).join(" ") || t("ua.unknown")],
        [t("ua.field.os"), [result.os.name, result.os.version].filter(Boolean).join(" ") || t("ua.unknown")],
        [t("ua.field.deviceVendor"), result.device.vendor ?? t("ua.unavailable")],
        [t("ua.field.deviceModel"), result.device.model ?? t("ua.unavailable")],
        [t("ua.field.deviceType"), result.device.type ?? t("ua.field.deviceTypeDefault")],
        [t("ua.field.cpuArchitecture"), result.cpu.architecture ?? t("ua.unavailable")]
    ];

    const rows = navigatorRows();
    const myResult = React.useMemo(() => new UAParser(navigator.userAgent).getResult(), []);
    const customResult = React.useMemo(() => customUa.trim() ? new UAParser(customUa).getResult() : null, [customUa]);

    return (
        <ToolSurface>
            <Stack spacing={{xs: 1.5, sm: 2}}>
                <Tabs variant="fullWidth" sx={{"& .MuiTab-root": {px: 0.5, minWidth: 0, overflowWrap: "anywhere"}}} value={tab} onChange={(_, value) => setTab(value)}>
                    <Tab value="mine" label={t("ua.tab.mine")}/>
                    <Tab value="parse" label={t("ua.tab.parse")}/>
                    <Tab value="examples" label={t("ua.tab.examples")}/>
                </Tabs>
                {tab === "mine" && (
                    <>
                        <TextField label="navigator.userAgent" value={navigator.userAgent} multiline minRows={4} slotProps={{htmlInput: {readOnly: true}}}/>
                        <Alert severity="info">
                            {t("ua.freezeNotice")}
                        </Alert>
                        <CopyButton label={t("ua.copyAsJson")} onCopy={() => copyText(JSON.stringify({...Object.fromEntries(rows), parsed: myResult}, null, 2))}/>
                        <Details rows={[...parsedRows(myResult).map(([label, value]) => [t("ua.parsedLabel", {label}), value]), ...rows]}/>
                    </>
                )}
                {tab === "parse" && (
                    <>
                        <TextField
                            label={t("ua.parseInputLabel")}
                            placeholder={uaExamples[0].value}
                            slotProps={{inputLabel: {shrink: true}}}
                            value={customUa}
                            onChange={event => setCustomUa(event.target.value)}
                            multiline
                            minRows={4}
                            fullWidth
                        />
                        {customResult && (
                            <>
                                <CopyButton label={t("ua.copyParsedAsJson")} onCopy={() => copyText(JSON.stringify(customResult, null, 2))}/>
                                <Details rows={parsedRows(customResult)}/>
                            </>
                        )}
                    </>
                )}
                {tab === "examples" && (
                    <TableContainer component={Paper} variant="outlined">
                        <Table size="small">
                            <TableHead>
                                <TableRow>
                                    <TableCell>{t("ua.column.browser")}</TableCell>
                                    <TableCell>{t("ua.column.os")}</TableCell>
                                    <TableCell>{t("ua.column.userAgent")}</TableCell>
                                </TableRow>
                            </TableHead>
                            <TableBody>
                                {uaExamples.map(example => (
                                    <TableRow key={`${example.browser}-${example.os}`}>
                                        <TableCell>{example.browser}</TableCell>
                                        <TableCell>{example.os}</TableCell>
                                        <TableCell sx={{wordBreak: "break-all"}}>
                                            <Box>{example.value}</Box>
                                            <Stack direction="row" spacing={1} useFlexGap sx={{mt: 1, flexWrap: "wrap"}}>
                                                <CopyButton onCopy={() => copyText(example.value)}/>
                                                <Button variant="outlined" onClick={() => {
                                                    setCustomUa(example.value);
                                                    setTab("parse");
                                                }}
                                                >
                                                    {t("ua.parse")}
                                                </Button>
                                            </Stack>
                                        </TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    </TableContainer>
                )}
            </Stack>
        </ToolSurface>
    );
};

export default UserAgentTool;
