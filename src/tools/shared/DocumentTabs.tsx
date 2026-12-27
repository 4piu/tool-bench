import React from "react";
import AddIcon from "@mui/icons-material/Add";
import CloseIcon from "@mui/icons-material/Close";
import {v4 as uuidV4} from "uuid";
import {Box, IconButton, InputBase, Stack, Tab, Tabs, Tooltip} from "@mui/material";
import {useTranslation} from "react-i18next";
import {useLocalStorageState} from "./hooks";

export type TabDocument<T> = T & { id: string; name: string };

export const useDocumentTabs = <T extends object,>(storageKey: string, createDocument: () => T) => {
    const {t} = useTranslation();
    const makeDocument = React.useCallback((name: string): TabDocument<T> => ({id: uuidV4(), name, ...createDocument()}), []);
    const initialDocuments = React.useMemo(() => [makeDocument(t("documentTabs.untitled", {n: 1}))], []);
    const [documents, setDocuments] = useLocalStorageState<Array<TabDocument<T>>>(`${storageKey}.documents`, initialDocuments);
    const [activeId, setActiveId] = useLocalStorageState(`${storageKey}.active`, initialDocuments[0].id);

    const activeDocument = documents.find(doc => doc.id === activeId) ?? documents[0];

    React.useEffect(() => {
        if (!documents.some(doc => doc.id === activeId) && documents.length) {
            setActiveId(documents[0].id);
        }
    }, [documents, activeId, setActiveId]);

    const addDocument = () => {
        const doc = makeDocument(t("documentTabs.untitled", {n: documents.length + 1}));
        setDocuments([...documents, doc]);
        setActiveId(doc.id);
        return doc.id;
    };

    const closeDocument = (id: string) => {
        const next = documents.filter(doc => doc.id !== id);
        if (!next.length) {
            const fresh = makeDocument(t("documentTabs.untitled", {n: 1}));
            setDocuments([fresh]);
            setActiveId(fresh.id);
            return;
        }
        setDocuments(next);
        if (activeId === id) setActiveId(next[0].id);
    };

    const closeAll = () => {
        const fresh = makeDocument(t("documentTabs.untitled", {n: 1}));
        setDocuments([fresh]);
        setActiveId(fresh.id);
    };

    const renameDocument = (id: string, name: string) => {
        setDocuments(documents.map(doc => doc.id === id ? {...doc, name} : doc));
    };

    const updateDocument = (id: string, patch: Partial<T>) => {
        setDocuments(documents.map(doc => doc.id === id ? {...doc, ...patch} : doc));
    };

    return {
        documents,
        activeId: activeDocument.id,
        activeDocument,
        setActiveId,
        addDocument,
        closeDocument,
        closeAll,
        renameDocument,
        updateDocument
    } as const;
};

export const DocumentTabsBar = <T extends object,>({documents, activeId, onSelect, onAdd, onClose, onCloseAll, onRename, hasContent}: {
    documents: Array<TabDocument<T>>;
    activeId: string;
    onSelect: (id: string) => void;
    onAdd: () => void;
    onClose: (id: string) => void;
    onCloseAll: () => void;
    hasContent: boolean;
    onRename: (id: string, name: string) => void;
}) => {
    const {t} = useTranslation();
    const [editingId, setEditingId] = React.useState<string | null>(null);
    const [draftName, setDraftName] = React.useState("");
    const cancelledRef = React.useRef(false);

    const startRename = (doc: TabDocument<T>) => {
        cancelledRef.current = false;
        setEditingId(doc.id);
        setDraftName(doc.name);
    };

    const commitRename = () => {
        if (cancelledRef.current) {
            cancelledRef.current = false;
            return;
        }
        const trimmed = draftName.trim();
        if (editingId && trimmed) onRename(editingId, trimmed);
        setEditingId(null);
    };

    const cancelRename = () => {
        cancelledRef.current = true;
        setEditingId(null);
    };

    return (
        <Stack direction="row" spacing={1} sx={{alignItems: "center"}}>
            <Tabs
                value={activeId}
                onChange={(_, value) => onSelect(value)}
                variant="scrollable"
                scrollButtons="auto"
                sx={{flex: 1, minHeight: 0, borderBottom: 1, borderColor: "divider"}}
            >
                {documents.map(doc => (
                    <Tab
                        key={doc.id}
                        value={doc.id}
                        component="div"
                        onKeyDown={event => {
                            if (editingId) return;
                            if (event.key === "F2") startRename(doc);
                            if (event.key === "Delete" && documents.length > 1) onClose(doc.id);
                        }}
                        sx={{minHeight: 40, py: 0.5, textTransform: "none"}}
                        label={
                            <Stack direction="row" spacing={0.75} sx={{alignItems: "center"}}>
                                {editingId === doc.id ? (
                                    <InputBase
                                        autoFocus
                                        inputProps={{"aria-label": doc.name}}
                                        value={draftName}
                                        onChange={event => setDraftName(event.target.value)}
                                        onClick={event => event.stopPropagation()}
                                        onMouseDown={event => event.stopPropagation()}
                                        onBlur={commitRename}
                                        onKeyDown={event => {
                                            if (event.key === "Enter") commitRename();
                                            if (event.key === "Escape") cancelRename();
                                        }}
                                        sx={{font: "inherit", width: 100}}
                                    />
                                ) : (
                                    <Box
                                        component="span"
                                        onClick={event => {
                                            if (doc.id === activeId) {
                                                event.stopPropagation();
                                                startRename(doc);
                                            }
                                        }}
                                    >
                                        {doc.name}
                                    </Box>
                                )}
                                {documents.length > 1 && editingId !== doc.id && (
                                    <CloseIcon
                                        fontSize="inherit"
                                        onClick={event => {
                                            event.stopPropagation();
                                            onClose(doc.id);
                                        }}
                                        sx={{fontSize: 28, p: 0.5, borderRadius: 1, "&:hover": {bgcolor: "action.hover"}}}
                                    />
                                )}
                            </Stack>
                        }
                    />
                ))}
            </Tabs>
            <Tooltip title={t("documentTabs.newTab")}>
                <IconButton aria-label={t("documentTabs.newTab")} onClick={onAdd}><AddIcon fontSize="small"/></IconButton>
            </Tooltip>
            {(hasContent || documents.length > 1) && (
                <Tooltip title={t("documentTabs.closeAllTabs")}>
                    <IconButton aria-label={t("documentTabs.closeAllTabs")} onClick={onCloseAll}><CloseIcon fontSize="small"/></IconButton>
                </Tooltip>
            )}
        </Stack>
    );
};
