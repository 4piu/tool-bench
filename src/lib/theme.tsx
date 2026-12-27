import React from "react";
import createCache from "@emotion/cache";
import {CacheProvider} from "@emotion/react";
import {CssBaseline} from "@mui/material";
import {ThemeProvider, createTheme} from "@mui/material/styles";
import rtlPlugin from "stylis-plugin-rtl";
import {useLanguageMode} from "./language";
import {useLocalStorageState} from "../tools/shared/hooks";

export type ThemeMode = "system" | "light" | "dark";

const getSystemPrefersDark = () => window.matchMedia("(prefers-color-scheme: dark)").matches;

const ltrCache = createCache({key: "mui", prepend: true});
const rtlCache = createCache({key: "muirtl", stylisPlugins: [rtlPlugin], prepend: true});

type ThemeModeContextValue = {
    mode: ThemeMode;
    resolvedMode: "light" | "dark";
    setMode: (mode: ThemeMode) => void;
};

const ThemeModeContext = React.createContext<ThemeModeContextValue | null>(null);

export const useThemeMode = () => {
    const context = React.useContext(ThemeModeContext);
    if (!context) throw new Error("useThemeMode must be used within ThemeModeProvider");
    return context;
};

export const ThemeModeProvider = ({children}: { children: React.ReactNode }) => {
    const {direction} = useLanguageMode();
    const [mode, setMode] = useLocalStorageState<ThemeMode>("toolbench-theme-mode", "system");
    const [systemPrefersDark, setSystemPrefersDark] = React.useState(() => getSystemPrefersDark());

    React.useEffect(() => {
        const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");
        const handleChange = (event: MediaQueryListEvent) => setSystemPrefersDark(event.matches);
        mediaQuery.addEventListener("change", handleChange);
        return () => mediaQuery.removeEventListener("change", handleChange);
    }, []);

    const resolvedMode: "light" | "dark" = mode === "system" ? (systemPrefersDark ? "dark" : "light") : mode;
    const theme = React.useMemo(() => createTheme({
        direction,
        palette: {
            mode: resolvedMode,
            ...(resolvedMode === "dark" ? {
                background: {default: "#111418", paper: "#1b2027"},
                text: {secondary: "#a4afbe"}
            } : {
                primary: {main: "#125da6"},
                background: {default: "#f4f6f9", paper: "#ffffff"},
                text: {secondary: "#606c7d"}
            })
        },
        shape: {borderRadius: 6},
        components: {
            MuiButton: {
                defaultProps: {disableElevation: true},
                styleOverrides: {root: {textTransform: "none", minHeight: 40, "@media (pointer: coarse)": {minHeight: 44}}}
            },
            MuiOutlinedInput: {
                styleOverrides: {notchedOutline: {borderColor: resolvedMode === "dark" ? "#8291a3" : "#788595"}}
            },
            MuiIconButton: {
                styleOverrides: {root: {"@media (pointer: coarse)": {minWidth: 40, minHeight: 40}}}
            },
            MuiTab: {styleOverrides: {root: {textTransform: "none"}}},
            MuiButtonBase: {
                styleOverrides: {
                    root: ({theme}) => ({
                        "&.Mui-focusVisible": {
                            outline: `2px solid ${theme.palette.primary.main}`, outlineOffset: 2,
                            boxShadow: `0 0 0 2px ${theme.palette.background.paper}`
                        },
                        "&.MuiCardActionArea-root.Mui-focusVisible, &.MuiTab-root.Mui-focusVisible": {outlineOffset: -3}
                    })
                }
            }
        }
    }), [resolvedMode, direction]);
    const value = React.useMemo(() => ({mode, resolvedMode, setMode}), [mode, resolvedMode, setMode]);

    React.useEffect(() => {
        const root = document.documentElement;
        const colorSchemeMeta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
        const darkReaderLock = document.querySelector<HTMLMetaElement>('meta[name="darkreader-lock"]');

        root.dataset.theme = resolvedMode;
        root.style.colorScheme = resolvedMode;
        if (colorSchemeMeta) colorSchemeMeta.content = resolvedMode;

        if (resolvedMode === "dark" && !darkReaderLock) {
            const lock = document.createElement("meta");
            lock.name = "darkreader-lock";
            document.head.appendChild(lock);
        } else if (resolvedMode === "light") {
            darkReaderLock?.remove();
        }
    }, [resolvedMode]);

    return (
        <ThemeModeContext.Provider value={value}>
            <CacheProvider value={direction === "rtl" ? rtlCache : ltrCache}>
                <ThemeProvider theme={theme}>
                    <CssBaseline/>
                    {children}
                </ThemeProvider>
            </CacheProvider>
        </ThemeModeContext.Provider>
    );
};
