import React from "react";
import {v4 as uuidV4} from "uuid";
import AddIcon from "@mui/icons-material/Add";
import CancelIcon from "@mui/icons-material/Cancel";
import DeleteIcon from "@mui/icons-material/Delete";
import {Box, Button, Checkbox, FormControl, IconButton, InputLabel, LinearProgress, ListItemText, MenuItem, Paper, Select, Stack, Tooltip, Typography} from "@mui/material";
import type {SelectChangeEvent} from "@mui/material/Select";
import {useTranslation} from "react-i18next";
import FileHashWorker from "../../workers/fileHash.worker.ts?worker";
import type {HashWorkerMessage} from "../../workers/fileHash.worker";
import {copyText, downloadText} from "../shared/browser";
import {useAsyncTask, useLocalStorageState} from "../shared/hooks";
import {CopyButton, DownloadButton, ToolSurface} from "../shared/ToolScaffold";

type HashJob = {
    taskId: string;
    file: File;
    hashAlgorithms: string[];
    resultMd5?: string;
    resultSha1?: string;
    resultSha256?: string;
    resultSha512?: string;
    error?: string;
    progress?: number;
    status?: "pending" | "processing" | "done" | "error" | "cancelled";
};

const algorithms = ["MD5", "SHA-1", "SHA-256", "SHA-512"];
const resultEntries = (job: HashJob) => [
    ["MD5", job.resultMd5],
    ["SHA-1", job.resultSha1],
    ["SHA-256", job.resultSha256],
    ["SHA-512", job.resultSha512]
].filter((entry): entry is [string, string] => Boolean(entry[1]));
const resultForHash = (job: HashJob) => resultEntries(job).map(([name, value]) => `${name}: ${value}`).join("\n");

const HashTool = () => {
    const {t, i18n} = useTranslation();
    const fileSize = new Intl.NumberFormat(i18n.language, {style: "unit", unit: "byte", unitDisplay: "long"});
    const [selectedAlgorithms, setSelectedAlgorithms] = useLocalStorageState<string[]>("hash.algorithms", ["SHA-256"]);
    const [concurrency, setConcurrency] = useLocalStorageState("hash.concurrency", Math.min(navigator.hardwareConcurrency || 1, 4));
    const [jobs, setJobs] = React.useState<HashJob[]>([]);
    const {running: processing, run, cancel} = useAsyncTask();
    const workersRef = React.useRef<Map<string, Worker>>(new Map());
    const resolversRef = React.useRef<Map<string, (job: HashJob | null) => void>>(new Map());
    const cancelledTaskIdsRef = React.useRef<Set<string>>(new Set());

    const addFiles = (files: FileList | null) => {
        if (!files) return;
        const selection = Array.from(files);
        setJobs(current => current.concat(selection.map(file => ({
            taskId: uuidV4(),
            file,
            hashAlgorithms: [],
            status: "pending"
        }))));
    };

    const runJob = (job: HashJob) => new Promise<HashJob | null>(resolve => {
        const worker = new FileHashWorker();
        workersRef.current.set(job.taskId, worker);
        resolversRef.current.set(job.taskId, resolve);
        worker.addEventListener("message", event => {
            const message = event.data as HashWorkerMessage;
            if (message.type === "progress") {
                setJobs(current => current.map(item => item.taskId === message.taskId ? {...item, progress: message.progress} : item));
                return;
            }
            workersRef.current.delete(job.taskId);
            resolversRef.current.delete(job.taskId);
            worker.terminate();
            resolve(message.job);
        });
        worker.postMessage(job);
    });

    const cleanupJob = (taskId: string) => {
        cancelledTaskIdsRef.current.add(taskId);
        workersRef.current.get(taskId)?.terminate();
        workersRef.current.delete(taskId);
        resolversRef.current.get(taskId)?.(null);
        resolversRef.current.delete(taskId);
    };

    const cancelJob = (taskId: string) => {
        cleanupJob(taskId);
        setJobs(current => current.map(item => item.taskId === taskId ? {...item, status: "cancelled", progress: undefined} : item));
    };

    const removeJob = (taskId: string) => {
        cleanupJob(taskId);
        setJobs(current => current.filter(item => item.taskId !== taskId));
    };

    const cancelAll = () => {
        cancel();
        jobs.filter(job => job.status === "pending" || job.status === "processing").forEach(job => cancelJob(job.taskId));
    };

    const hashAll = () => run(async isCancelled => {
        cancelledTaskIdsRef.current.clear();
        const queue: HashJob[] = jobs.map(job => ({
            ...job,
            hashAlgorithms: selectedAlgorithms,
            status: "pending",
            progress: undefined,
            error: undefined,
            resultMd5: undefined,
            resultSha1: undefined,
            resultSha256: undefined,
            resultSha512: undefined
        }));
        setJobs(queue);
        let cursor = 0;
        const workerCount = Math.max(1, Math.min(concurrency, queue.length));

        const runNext = async (): Promise<void> => {
            if (isCancelled()) return;
            const index = cursor++;
            if (index >= queue.length) return;
            const job = queue[index];
            if (cancelledTaskIdsRef.current.has(job.taskId)) return runNext();
            setJobs(current => current.map(item => item.taskId === job.taskId ? {...item, status: "processing", progress: 0} : item));
            const result = await runJob(job);
            if (result && !cancelledTaskIdsRef.current.has(job.taskId)) {
                setJobs(current => current.map(item => item.taskId === job.taskId ? {...result, status: result.error ? "error" : "done"} : item));
            }
            await runNext();
        };

        await Promise.all(Array.from({length: workerCount}, runNext));
    });

    const exportRows = () => jobs
        .map(job => ({
            file: job.file.name,
            algorithms: job.hashAlgorithms.join(" + "),
            md5: job.resultMd5 ?? "",
            sha1: job.resultSha1 ?? "",
            sha256: job.resultSha256 ?? "",
            sha512: job.resultSha512 ?? "",
            error: job.error ?? ""
        }));

    const exportCsv = () => [
        "file,algorithms,md5,sha1,sha256,sha512,error",
        ...exportRows().map(row => [row.file, row.algorithms, row.md5, row.sha1, row.sha256, row.sha512, row.error]
            .map(value => `"${value.replace(/"/g, "\"\"")}"`)
            .join(","))
    ].join("\n");

    return (
        <ToolSurface>
            <Stack spacing={{xs: 1.5, sm: 2}}>
                <Stack direction={{xs: "column", sm: "row"}} spacing={2}>
                    <FormControl sx={{minWidth: 0, flex: 1}}>
                        <InputLabel id="hash-algorithms-label">{t("hash.algorithms")}</InputLabel>
                        <Select<string[]> labelId="hash-algorithms-label"
                            multiple
                            sx={{"& .MuiSelect-select.MuiInputBase-input": {whiteSpace: "normal", height: "auto"}}}
                            value={selectedAlgorithms}
                            label={t("hash.algorithms")}
                            onChange={(event: SelectChangeEvent<string[]>) => {
                                const value = event.target.value;
                                setSelectedAlgorithms(typeof value === "string" ? value.split(",") : value);
                            }}
                            renderValue={selected => selected.join(", ")}
                        >
                            {algorithms.map(value => (
                                <MenuItem key={value} value={value}>
                                    <Checkbox checked={selectedAlgorithms.includes(value)} size="small"/>
                                    <ListItemText primary={value}/>
                                </MenuItem>
                            ))}
                        </Select>
                    </FormControl>
                    <FormControl sx={{width: {sm: 190}}}>
                        <InputLabel id="hash-concurrency-label">{t("hash.concurrency")}</InputLabel>
                        <Select labelId="hash-concurrency-label" value={String(concurrency)} label={t("hash.concurrency")} onChange={(event: SelectChangeEvent) => setConcurrency(Number(event.target.value))}>
                            {[1, 2, 4, 8, 16].map(value => <MenuItem key={value} value={value}>{value}</MenuItem>)}
                        </Select>
                    </FormControl>
                </Stack>
                <Paper
                    variant="outlined"
                    sx={{display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "center", gap: 1.5,
                        p: {xs: 1.5, sm: 3}, textAlign: "center", borderStyle: "dashed", borderColor: "text.secondary"}}
                    onDragOver={event => event.preventDefault()}
                    onDrop={event => {
                        event.preventDefault();
                        addFiles(event.dataTransfer.files);
                    }}
                >
                    <Button component="label" startIcon={<AddIcon/>} variant="outlined">
                        {t("hash.addFiles")}
                        <input hidden multiple type="file" onChange={event => {
                            addFiles(event.target.files);
                            event.target.value = "";
                        }}/>
                    </Button>
                    <Typography variant="body2" color="textSecondary">{t("hash.dragDrop")}</Typography>
                </Paper>
                {!!jobs.length && (
                    <Stack direction="row" spacing={1} sx={{flexWrap: "wrap"}} useFlexGap>
                        <Button variant="contained" onClick={hashAll} disabled={processing || !selectedAlgorithms.length}>{t("hash.hashAll")}</Button>
                        {processing && <Button color="error" variant="outlined" startIcon={<CancelIcon/>} onClick={cancelAll} sx={{flex: "0 0 auto"}}>{t("hash.cancelAll")}</Button>}
                        <DownloadButton label={t("hash.exportJson")} onDownload={() => downloadText("hashes.json", JSON.stringify(exportRows(), null, 2))}/>
                        <DownloadButton label={t("hash.exportCsv")} onDownload={() => downloadText("hashes.csv", exportCsv())}/>
                    </Stack>
                )}
                {processing && <LinearProgress aria-label={t("hash.hashAll")}/>}
                {!!jobs.length && <Stack spacing={1}>
                    {jobs.map(job => (
                        <Paper key={job.taskId} variant="outlined" sx={{p: {xs: 1.5, sm: 2}}}>
                            <Stack direction="row" spacing={1} sx={{alignItems: "center", flexWrap: "wrap"}} useFlexGap>
                                <Box sx={{flex: "1 1 200px", minWidth: 0}}>
                                    <Typography variant="subtitle2" sx={{overflowWrap: "anywhere"}}><bdi>{job.file.name}</bdi></Typography>
                                    <Typography variant="caption" color="textSecondary">{fileSize.format(job.file.size)}</Typography>
                                    <Typography variant="body2" color={job.error ? "error" : resultForHash(job) ? "textPrimary" : "textSecondary"} dir="auto" sx={{overflowWrap: "anywhere", whiteSpace: "pre-line", fontFamily: resultForHash(job) ? "monospace" : undefined}}>
                                        {job.error || resultForHash(job) || t(`hash.status.${job.status ?? "pending"}`)}
                                    </Typography>
                                    {job.status === "processing" && (
                                        <LinearProgress aria-label={job.file.name} variant="determinate" value={Math.round((job.progress ?? 0) * 100)} sx={{mt: 1}}/>
                                    )}
                                </Box>
                                {resultForHash(job) && <CopyButton label={t("hash.copyHash")} onCopy={() => copyText(resultForHash(job))}/>}
                                {(job.status === "pending" || job.status === "processing") && (
                                    <Tooltip title={t("hash.cancel")}>
                                        <IconButton aria-label={t("hash.cancel") + " " + job.file.name} onClick={() => cancelJob(job.taskId)}>
                                            <CancelIcon/>
                                        </IconButton>
                                    </Tooltip>
                                )}
                                <Tooltip title={t("hash.remove")}>
                                    <IconButton aria-label={t("hash.remove") + " " + job.file.name} onClick={() => removeJob(job.taskId)}>
                                        <DeleteIcon/>
                                    </IconButton>
                                </Tooltip>
                            </Stack>
                        </Paper>
                    ))}
                </Stack>}
            </Stack>
        </ToolSurface>
    );
};

export default HashTool;
