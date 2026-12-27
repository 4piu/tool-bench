import React from "react";
import BrightnessAutoIcon from "@mui/icons-material/BrightnessAuto";
import CheckIcon from "@mui/icons-material/Check";
import CloseIcon from "@mui/icons-material/Close";
import DarkModeIcon from "@mui/icons-material/DarkMode";
import LightModeIcon from "@mui/icons-material/LightMode";
import SearchIcon from "@mui/icons-material/Search";
import TranslateIcon from "@mui/icons-material/Translate";
import {
    AppBar,
    Box,
    Card,
    CardActionArea,
    CardContent,
    CircularProgress,
    Container,
    IconButton,
    ListItemButton,
    ListItemIcon,
    ListItemText,
    Menu,
    MenuItem,
    Paper,
    Stack,
    TextField,
    Toolbar,
    Tooltip,
    Typography
} from "@mui/material";
import {useTranslation} from "react-i18next";
import {supportedLanguages} from "./lib/i18n";
import {findTool, tools} from "./tools/registry";
import type {ToolId} from "./tools/types";
import {PendingKeyProvider} from "./tools/shared/PendingKeys";
import {useLanguageMode, type LanguageMode} from "./lib/language";
import {useThemeMode, type ThemeMode} from "./lib/theme";

const toolFromHash = () => {
    const toolId = window.location.hash.replace(/^#\/?/, "");
    if (toolId === "sound") return "tone-generator";
    return findTool(toolId as ToolId) ? toolId as ToolId : "home";
};

const LOADING_INDICATOR_DELAY_MS = 200;

const LoadingTool = () => {
    const {t} = useTranslation();
    const [show, setShow] = React.useState(false);

    React.useEffect(() => {
        const timer = window.setTimeout(() => setShow(true), LOADING_INDICATOR_DELAY_MS);
        return () => window.clearTimeout(timer);
    }, []);

    if (!show) return null;

    return (
        <Container maxWidth="md" sx={{py: 6, textAlign: "center"}}>
            <CircularProgress aria-label={t("app.loadingTool")}/>
            <Typography sx={{mt: 2}} color="textSecondary">{t("app.loadingTool")}</Typography>
        </Container>
    );
};

const THEME_MODE_ICONS: Record<ThemeMode, React.ReactNode> = {
    system: <BrightnessAutoIcon/>,
    light: <LightModeIcon/>,
    dark: <DarkModeIcon/>
};

const NEXT_THEME_MODE: Record<ThemeMode, ThemeMode> = {
    system: "light",
    light: "dark",
    dark: "system"
};

const ThemeToggle = () => {
    const {t} = useTranslation();
    const {mode, setMode} = useThemeMode();
    const label = t(`theme.${mode}`);

    return (
        <IconButton
            color="inherit"
            aria-label={label}
            title={label}
            onClick={() => setMode(NEXT_THEME_MODE[mode])}
        >
            {THEME_MODE_ICONS[mode]}
        </IconButton>
    );
};

const LanguageToggle = () => {
    const {t} = useTranslation();
    const {mode, setMode} = useLanguageMode();
    const [anchorEl, setAnchorEl] = React.useState<HTMLElement | null>(null);
    const label = t("language.label");

    const choose = (next: LanguageMode) => {
        setMode(next);
        setAnchorEl(null);
    };

    return (
        <>
            <IconButton
                color="inherit"
                aria-label={label}
                title={label}
                onClick={event => setAnchorEl(event.currentTarget)}
            >
                <TranslateIcon/>
            </IconButton>
            <Menu anchorEl={anchorEl} open={Boolean(anchorEl)} onClose={() => setAnchorEl(null)}>
                <MenuItem selected={mode === "system"} onClick={() => choose("system")}>
                    <ListItemIcon>{mode === "system" && <CheckIcon fontSize="small"/>}</ListItemIcon>
                    <ListItemText>{t("language.system")}</ListItemText>
                </MenuItem>
                {supportedLanguages.map(language => (
                    <MenuItem key={language.code} selected={mode === language.code} onClick={() => choose(language.code)}>
                        <ListItemIcon>{mode === language.code && <CheckIcon fontSize="small"/>}</ListItemIcon>
                        <ListItemText>{language.label}</ListItemText>
                    </MenuItem>
                ))}
            </Menu>
        </>
    );
};

const Home = ({onSelectTool}: { onSelectTool: (toolId: ToolId) => void }) => {
    const {t} = useTranslation();

    return (
        <Container maxWidth="lg" sx={{px: {xs: 1.5, sm: 3}, py: {xs: 1.5, sm: 3}}}>
            <Box component="ul" sx={{
                listStyle: "none", m: 0, p: 0, display: "grid", gridAutoRows: "1fr", gap: {xs: 1, sm: 1.5},
                gridTemplateColumns: {xs: "minmax(0, 1fr)", sm: "repeat(2, minmax(0, 1fr))", md: "repeat(3, minmax(0, 1fr))"}
            }}>
                {tools.map(tool => (
                    <Card key={tool.id} component="li" variant="outlined" sx={{borderRadius: 2}}>
                        <CardActionArea href={`#/${tool.id}`} onClick={event => {
                            if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                            event.preventDefault();
                            onSelectTool(tool.id);
                        }} sx={{height: "100%", display: "flex", alignItems: "stretch", textAlign: "start"}}>
                            <CardContent sx={{
                                flex: 1, display: "flex", alignItems: "flex-start", gap: {xs: 1, sm: 1.5},
                                p: {xs: 1.25, sm: 1.75}, "&:last-child": {pb: {xs: 1.25, sm: 1.75}}
                            }}>
                                <Box sx={{color: "primary.main", display: "flex", flexShrink: 0}}>{tool.icon}</Box>
                                <Box sx={{minWidth: 0, overflowWrap: "anywhere"}}>
                                    <Typography component="h2" variant="subtitle1" sx={{fontWeight: 600, lineHeight: 1.4}}>
                                        {t(tool.titleKey)}
                                    </Typography>
                                    <Typography variant="body2" color="textSecondary" sx={{mt: 0.25, display: "-webkit-box",
                                        WebkitBoxOrient: "vertical", WebkitLineClamp: 2, overflow: "hidden"}}>
                                        {t(tool.descriptionKey)}
                                    </Typography>
                                </Box>
                            </CardContent>
                        </CardActionArea>
                    </Card>
                ))}
            </Box>
        </Container>
    );
};

const ToolSearch = ({activeTool, onSelectTool}: {
    activeTool: ToolId | "home";
    onSelectTool: (toolId: ToolId) => void;
}) => {
    const {t} = useTranslation();
    const [query, setQuery] = React.useState("");
    const [open, setOpen] = React.useState(false);
    const [expanded, setExpanded] = React.useState(false);
    const containerRef = React.useRef<HTMLDivElement | null>(null);
    const filteredTools = tools.filter(tool => `${t(tool.titleKey)} ${t(tool.descriptionKey)} ${tool.id}`.toLowerCase().includes(query.toLowerCase()));

    const closeSearch = () => {
        setOpen(false);
        setExpanded(false);
    };

    const selectTool = (toolId: ToolId) => {
        onSelectTool(toolId);
        setQuery("");
        closeSearch();
    };

    React.useEffect(() => {
        if (!open) return;
        const handlePointerDown = (event: MouseEvent) => {
            if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
                closeSearch();
            }
        };
        document.addEventListener("mousedown", handlePointerDown);
        return () => document.removeEventListener("mousedown", handlePointerDown);
    }, [open]);

    const resultRows = (
        <>
            {filteredTools.map(tool => (
                <ListItemButton
                    key={tool.id}
                    component="button"
                    type="button"
                    selected={activeTool === tool.id}
                    onMouseDown={event => event.preventDefault()}
                    onClick={() => selectTool(tool.id)}
                    sx={{borderRadius: 1, p: 1, width: "100%", textAlign: "start"}}
                >
                    <Stack direction="row" spacing={1.5} sx={{alignItems: "center"}}>
                        <Box sx={{color: "primary.main", display: "flex"}}>{tool.icon}</Box>
                        <Box>
                            <Typography variant="body2">{t(tool.titleKey)}</Typography>
                            <Typography variant="caption" color="textSecondary">{t(tool.descriptionKey)}</Typography>
                        </Box>
                    </Stack>
                </ListItemButton>
            ))}
            {!filteredTools.length && (
                <Typography variant="body2" color="textSecondary" sx={{p: 1.5}}>
                    {t("app.noMatchingTools")}
                </Typography>
            )}
        </>
    );

    return (
        <Box ref={containerRef} sx={{position: "relative", flexShrink: 0, width: {sm: 224, md: 320}}}>
            <IconButton
                color="inherit"
                aria-label={t("app.searchLabel")}
                onClick={() => setExpanded(current => {
                    const next = !current;
                    setOpen(next);
                    return next;
                })}
                sx={{display: {xs: "inline-flex", sm: "none"}}}
            >
                <SearchIcon/>
            </IconButton>
            <TextField
                size="small"
                label={t("app.searchLabel")}
                value={query}
                onChange={event => {
                    setQuery(event.target.value);
                    setOpen(true);
                }}
                onFocus={() => setOpen(true)}
                onBlur={() => window.setTimeout(() => {
                    if (!containerRef.current?.contains(document.activeElement)) closeSearch();
                }, 0)}
                onKeyDown={event => {
                    if (event.key === "Enter" && filteredTools[0]) selectTool(filteredTools[0].id);
                    if (event.key === "Escape") closeSearch();
                }}
                placeholder={t("app.searchPlaceholder")}
                fullWidth
                sx={{
                    display: {xs: "none", sm: "block"},
                    "& .MuiInputBase-root": {
                        bgcolor: "background.paper"
                    }
                }}
            />
            {open && (
                <Paper
                    elevation={6}
                    sx={{
                        display: {xs: "none", sm: "block"},
                        position: "absolute",
                        top: "calc(100% + 8px)",
                        insetInlineEnd: 0,
                        zIndex: theme => theme.zIndex.appBar + 1,
                        width: "min(420px, 90vw)",
                        maxHeight: 360,
                        overflow: "auto",
                        p: 0.5
                    }}
                >
                    {resultRows}
                </Paper>
            )}
            {expanded && (
                <Paper
                    elevation={6}
                    square
                    sx={{
                        display: {xs: "flex", sm: "none"},
                        flexDirection: "column",
                        position: "fixed",
                        left: 0,
                        right: 0,
                        top: 0,
                        maxHeight: "100dvh",
                        zIndex: theme => theme.zIndex.appBar + 1
                    }}
                >
                    <Stack direction="row" spacing={1} sx={{alignItems: "center", p: 1}}>
                        <TextField
                            size="small"
                            label={t("app.searchLabel")}
                            value={query}
                            autoFocus
                            onChange={event => {
                                setQuery(event.target.value);
                                setOpen(true);
                            }}
                            onKeyDown={event => {
                                if (event.key === "Enter" && filteredTools[0]) selectTool(filteredTools[0].id);
                                if (event.key === "Escape") closeSearch();
                            }}
                            placeholder={t("app.searchPlaceholder")}
                            fullWidth
                        />
                        <IconButton aria-label={t("app.closeSearch")} onClick={closeSearch}>
                            <CloseIcon/>
                        </IconButton>
                    </Stack>
                    <Box sx={{overflow: "auto", px: 1, pb: 1, minHeight: 0}}>
                        {resultRows}
                    </Box>
                </Paper>
            )}
        </Box>
    );
};

const App = () => {
    const {t} = useTranslation();
    const [activeTool, setActiveTool] = React.useState<ToolId | "home">(() => toolFromHash());
    const selectedTool = findTool(activeTool);
    const hasUnsavedKeys = React.useRef(false);
    const title = selectedTool ? t(selectedTool.titleKey) : "ToolBench";
    const ActiveComponent = React.useMemo(
        () => selectedTool ? React.lazy(selectedTool.loader) : null,
        [selectedTool]
    );

    React.useEffect(() => {
        document.title = title;
    }, [title]);

    const handleHashChange = React.useEffectEvent(() => {
        const next = toolFromHash();
        if (next !== activeTool && hasUnsavedKeys.current && !window.confirm(t("security.leave"))) {
            window.history.replaceState(window.history.state, "", "#/" + activeTool);
            return;
        }
        if (/^#\/?sound$/.test(window.location.hash)) window.history.replaceState(window.history.state, "", "#/tone-generator");
        setActiveTool(next);
    });
    React.useEffect(() => {
        handleHashChange();
        window.addEventListener("hashchange", handleHashChange);
        return () => window.removeEventListener("hashchange", handleHashChange);
    }, []);

    const selectTool = (toolId: ToolId | "home") => {
        window.location.hash = toolId === "home" ? "" : `/${toolId}`;
    };

    return (
        <Box sx={{minHeight: "100dvh", display: "flex", flexDirection: "column"}}>
            <AppBar position="sticky" color="default" elevation={0} sx={{bgcolor: "background.paper", borderBottom: 1, borderColor: "divider"}}>
                <Toolbar disableGutters sx={{px: {xs: 1, sm: 2}, gap: {xs: 0.5, sm: 1}, "&&": {minHeight: {xs: 52, sm: 60}}}}>
                    {selectedTool ? (
                        <Tooltip title={t("app.home")}>
                            <IconButton href="#" aria-label={t("app.home")} color="primary" sx={{flexShrink: 0, width: 40, height: 40}}>
                                {selectedTool.icon}
                            </IconButton>
                        </Tooltip>
                    ) : (
                        <Box component="img" src={`${import.meta.env.BASE_URL}favicon.png`} alt="" width={32} height={32} sx={{mx: 0.5, flexShrink: 0}}/>
                    )}
                    <Typography component="h1" sx={{flex: 1, minWidth: 0, py: 0.5, fontSize: {xs: "1rem", sm: "1.25rem"},
                        fontWeight: 600, lineHeight: 1.2, overflowWrap: "anywhere"}}>
                        {title}
                    </Typography>
                    <Stack direction="row" sx={{alignItems: "center", flexShrink: 0, gap: {sm: 0.5}}}>
                        <ToolSearch activeTool={activeTool} onSelectTool={selectTool}/>
                        <LanguageToggle/>
                        <ThemeToggle/>
                    </Stack>
                </Toolbar>
            </AppBar>

            <Box component="main" sx={{flex: 1, display: "flex", flexDirection: "column"}}>
                {activeTool === "home" || !selectedTool || !ActiveComponent ? (
                    <Home onSelectTool={selectTool}/>
                ) : (
                    <React.Suspense fallback={<LoadingTool/>}>
                        <PendingKeyProvider key={activeTool} guard={hasUnsavedKeys}>
                            <ActiveComponent/>
                        </PendingKeyProvider>
                    </React.Suspense>
                )}
            </Box>

            {activeTool === "home" && (
                <Box
                    component="footer"
                    sx={{
                        bgcolor: "background.paper",
                        borderTop: 1, borderColor: "divider",
                        color: "text.secondary"
                    }}
                >
                    <Container maxWidth="lg" sx={{px: {xs: 1.5, sm: 3}, py: {xs: 1.5, sm: 2}}}>
                        <Typography variant="body2" color="inherit">
                            {t("app.footer")}
                        </Typography>
                    </Container>
                </Box>
            )}
        </Box>
    );
};

export default App;
