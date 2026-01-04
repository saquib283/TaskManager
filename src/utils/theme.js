export const LightTheme = {
    dark: false,
    colors: {
        // Surfaces
        background: '#FFFFFF',
        card: '#FFFFFF',
        border: '#E5E7EB',

        // Text
        text: '#111827',
        textSecondary: '#6B7280',

        // Brand and feedback
        primary: '#D32F2F',           // toned-down red
        notification: '#D32F2F',
        success: '#27AE60',
        warning: '#F59E0B',
        info: '#2563EB',
        danger: '#D32F2F',
    },
    tokens: {
        spacing: { xs: 4, sm: 8, md: 12, lg: 16, xl: 24 },
        radius: { sm: 6, md: 10, lg: 14 },
        fontSizes: { xs: 12, sm: 14, md: 16, lg: 20, xl: 24 },
    },
};

export const DarkTheme = {
    dark: true,
    colors: {
        // Surfaces
        background: '#111827',        // gray-900
        card: '#0F172A',              // slate-900
        border: '#334155',            // slate-700

        // Text
        text: '#F5F7FB',
        textSecondary: '#9CA3AF',

        // Brand and feedback
        primary: '#EF5350',           // slightly brighter for dark
        notification: '#EF5350',
        success: '#2ECC71',
        warning: '#FBBF24',
        info: '#3B82F6',
        danger: '#EF5350',
    },
    tokens: {
        spacing: { xs: 4, sm: 8, md: 12, lg: 16, xl: 24 },
        radius: { sm: 6, md: 10, lg: 14 },
        fontSizes: { xs: 12, sm: 14, md: 16, lg: 20, xl: 24 },
    },
};
