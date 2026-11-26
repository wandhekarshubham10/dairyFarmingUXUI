import { createTheme } from '@mui/material/styles'

export const theme = createTheme({
  palette: {
    primary: { main: '#176B45', dark: '#115537', light: '#EAF5EF' },
    background: { default: '#F4F7F5', paper: '#FFFFFF' },
    text: { primary: '#17342A', secondary: '#66756F' },
  },
  shape: { borderRadius: 12 },
  typography: { fontFamily: 'Inter, "Segoe UI", Arial, sans-serif', button: { textTransform: 'none', fontWeight: 700 } },
  components: {
    MuiButton: { defaultProps: { disableElevation: true }, styleOverrides: { root: { minHeight: 44 } } },
    MuiTextField: { defaultProps: { size: 'small' } },
  },
})
