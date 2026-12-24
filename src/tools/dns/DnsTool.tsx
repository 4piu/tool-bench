import React from "react";
import SearchIcon from "@mui/icons-material/Search";
import {
    Alert,
    Box,
    Button,
    FormControl,
    FormControlLabel,
    InputLabel,
    LinearProgress,
    MenuItem,
    Paper,
    Select,
    Stack,
    Switch,
    Table,
    TableBody,
    TableCell,
    TableContainer,
    TableHead,
    TableRow,
    TextField
} from "@mui/material";
import type {SelectChangeEvent} from "@mui/material/Select";
import {useTranslation} from "react-i18next";
import {queryDns} from "../../lib/dns";
import {useLocalStorageState} from "../shared/hooks";
import {ToolSurface} from "../shared/ToolScaffold";

const dnsProviders = [
    {name: "Cloudflare", url: "https://cloudflare-dns.com/dns-query"},
    {name: "Google", url: "https://dns.google/dns-query"},
    {name: "Quad9", url: "https://dns.quad9.net/dns-query"},
    {name: "AdGuard", url: "https://dns.adguard.com/dns-query"},
    {name: "OpenDNS", url: "https://doh.opendns.com/dns-query"}
];

const commonTypes = ["A", "AAAA", "CNAME", "MX", "NS", "TXT", "CAA"];
const advancedTypes = ["DNAME", "DNSKEY", "DS", "HINFO", "NSEC", "NSEC3", "PTR", "RP", "RRSIG", "SOA", "SRV"];
const dnsClasses = ["IN", "CS", "CH", "HS", "ANY"];

type DnsAnswer = {
    name?: string;
    type?: string;
    class?: string;
    ttl?: number;
    data?: unknown;
};

type DnsResponse = {
    answers?: DnsAnswer[];
};

type DnsRow = DnsAnswer & {
    query: string;
};

const parseNames = (value: string) => value
    .split(/[\s,]+/)
    .map(item => item.trim())
    .filter(Boolean);

const stringifyData = (data: unknown) => {
    if (typeof data === "string") return data;
    if (data === undefined || data === null) return "";
    return JSON.stringify(data);
};

const DnsTool = () => {
    const {t} = useTranslation();
    const [name, setName] = useLocalStorageState("dns.name", "");
    const [type, setType] = useLocalStorageState("dns.type", "A");
    const [dnsClass, setDnsClass] = useLocalStorageState("dns.class", "IN");
    const [savedEndpoint, setSavedEndpoint] = useLocalStorageState("dns.serverUrl", dnsProviders[0].url);
    const provider = dnsProviders.some(({url}) => url === savedEndpoint) ? savedEndpoint : "custom";
    const [customUrl, setCustomUrl] = useLocalStorageState("dns.customServerUrl",
        provider === "custom" && savedEndpoint !== "custom" ? savedEndpoint : "");
    const serverUrl = provider === "custom" ? customUrl.trim() : provider;
    const [method, setMethod] = useLocalStorageState<"GET" | "POST">("dns.method", "GET");
    const [showAdvanced, setShowAdvanced] = useLocalStorageState("dns.advanced", false);
    const [showRaw, setShowRaw] = useLocalStorageState("dns.raw", false);
    const [loading, setLoading] = React.useState(false);
    const [result, setResult] = React.useState("");
    const [rows, setRows] = React.useState<DnsRow[]>([]);
    const [error, setError] = React.useState("");
    const [latency, setLatency] = React.useState<number | null>(null);
    const typeOptions = showAdvanced ? commonTypes.concat(advancedTypes) : commonTypes;
    const names = parseNames(name);
    const fieldId = React.useId();

    const lookup = async () => {
        setLoading(true);
        setError("");
        setRows([]);
        setResult("");
        setLatency(null);
        try {
            const started = performance.now();
            const responses = await Promise.all(names.map(async query => ({
                query,
                response: await queryDns(query, type, dnsClass, serverUrl, method) as DnsResponse
            })));
            setLatency(Math.round(performance.now() - started));
            setRows(responses.flatMap(({query, response}) => (response.answers ?? []).map(answer => ({...answer, query}))));
            setResult(JSON.stringify(responses.length === 1 ? responses[0].response : responses, null, 2));
        } catch (err) {
            setError(err instanceof Error ? err.message : t("dns.lookupFailed"));
        } finally {
            setLoading(false);
        }
    };

    return (
        <ToolSurface>
            <Stack spacing={{xs: 1.5, sm: 2}}>
                <Box sx={{display: "grid", alignItems: "start", gap: {xs: 1, sm: 1.5}, gridTemplateColumns: {
                    xs: "repeat(2, minmax(0, 1fr))", sm: "minmax(0, 1fr) minmax(104px, auto) minmax(96px, auto) auto"
                }}}>
                    <TextField label={t("dns.domains")} helperText={t("dns.domainsHelp")} value={name} onChange={event => setName(event.target.value)}
                               placeholder="example.com" slotProps={{inputLabel: {shrink: true}}} multiline minRows={1}
                               sx={{gridColumn: {xs: "1 / -1", sm: "auto"}}}/>
                    <FormControl>
                        <InputLabel id={`${fieldId}-type`}>{t("dns.type")}</InputLabel>
                        <Select labelId={`${fieldId}-type`} value={type} label={t("dns.type")} onChange={event => setType(event.target.value)}>
                            {typeOptions.map(value => <MenuItem key={value} value={value}>{value}</MenuItem>)}
                        </Select>
                    </FormControl>
                    <FormControl>
                        <InputLabel id={`${fieldId}-class`}>{t("dns.class")}</InputLabel>
                        <Select labelId={`${fieldId}-class`} value={dnsClass} label={t("dns.class")} onChange={event => setDnsClass(event.target.value)}>
                            {dnsClasses.map(value => <MenuItem key={value} value={value}>{value}</MenuItem>)}
                        </Select>
                    </FormControl>
                    <Button variant="contained" startIcon={<SearchIcon/>} onClick={lookup} disabled={!names.length || !serverUrl || loading}
                            sx={{gridColumn: {xs: "1 / -1", sm: "auto"}, minHeight: {xs: 44, sm: 56}}}>
                        {t("dns.lookup")}
                    </Button>
                </Box>
                <Box sx={{display: "grid", gap: {xs: 1, sm: 1.5}, gridTemplateColumns: "minmax(0, 1fr) minmax(96px, auto)"}}>
                    <FormControl>
                        <InputLabel id={`${fieldId}-provider`}>{t("dns.dohProvider")}</InputLabel>
                        <Select labelId={`${fieldId}-provider`} value={provider} label={t("dns.dohProvider")}
                                onChange={event => setSavedEndpoint(event.target.value)}>
                            {dnsProviders.map(({name, url}) => <MenuItem key={url} value={url}>{name}</MenuItem>)}
                            <MenuItem value="custom">{t("dns.customProvider")}</MenuItem>
                        </Select>
                    </FormControl>
                    <FormControl>
                        <InputLabel id={`${fieldId}-method`}>{t("dns.method")}</InputLabel>
                        <Select labelId={`${fieldId}-method`} value={method} label={t("dns.method")}
                                onChange={(event: SelectChangeEvent) => setMethod(event.target.value as "GET" | "POST")}>
                            <MenuItem value="GET">GET</MenuItem>
                            <MenuItem value="POST">POST</MenuItem>
                        </Select>
                    </FormControl>
                    {provider === "custom" && (
                        <TextField label={t("dns.customDohUrl")} value={customUrl} onChange={event => setCustomUrl(event.target.value)}
                                   placeholder="https://resolver.example/dns-query" sx={{gridColumn: "1 / -1"}}
                                   slotProps={{inputLabel: {shrink: true}, htmlInput: {dir: "ltr", inputMode: "url", spellCheck: false}}}/>
                    )}
                </Box>
                <Stack direction={{xs: "column", sm: "row"}} spacing={1}>
                    <FormControlLabel control={<Switch checked={showAdvanced} onChange={event => setShowAdvanced(event.target.checked)}/>} label={t("dns.showAdvanced")}/>
                    <FormControlLabel control={<Switch checked={showRaw} onChange={event => setShowRaw(event.target.checked)}/>} label={t("dns.showRaw")}/>
                </Stack>
                {loading && <LinearProgress/>}
                {error && <Alert severity="error">{error}</Alert>}
                {latency !== null && !loading && <Alert severity="info">{t("dns.latency", {latency})}</Alert>}
                {!showRaw && rows.length > 0 && (
                    <TableContainer component={Paper} variant="outlined">
                        <Table size="small">
                            <TableHead>
                                <TableRow>
                                    <TableCell>{t("dns.column.query")}</TableCell>
                                    <TableCell>{t("dns.column.name")}</TableCell>
                                    <TableCell>{t("dns.column.type")}</TableCell>
                                    <TableCell>{t("dns.column.class")}</TableCell>
                                    <TableCell>{t("dns.column.ttl")}</TableCell>
                                    <TableCell>{t("dns.column.data")}</TableCell>
                                </TableRow>
                            </TableHead>
                            <TableBody>
                                {rows.map((row, index) => (
                                    <TableRow key={`${row.query}-${row.name}-${row.type}-${index}`}>
                                        <TableCell>{row.query}</TableCell>
                                        <TableCell>{row.name}</TableCell>
                                        <TableCell>{row.type}</TableCell>
                                        <TableCell>{row.class}</TableCell>
                                        <TableCell>{row.ttl}</TableCell>
                                        <TableCell sx={{wordBreak: "break-word"}}>{stringifyData(row.data)}</TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    </TableContainer>
                )}
                {!showRaw && !loading && !error && result && rows.length === 0 && <Alert severity="warning">{t("dns.noAnswers")}</Alert>}
                {showRaw && <TextField value={result} multiline minRows={12} fullWidth slotProps={{htmlInput: {readOnly: true}}}/>}
            </Stack>
        </ToolSurface>
    );
};

export default DnsTool;
