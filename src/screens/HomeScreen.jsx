import React, { useEffect, useContext } from "react";
import { StyleSheet, View, Image, ActivityIndicator, StatusBar } from "react-native";
import { Text } from "react-native-paper";
import auth from '@react-native-firebase/auth';
import firestore from '@react-native-firebase/firestore';

// Imports
import { checkSecurityStatus } from "../utils/developerMode";
import { ThemeContext } from "../context/ThemeContext";

export default function HomeScreen({ navigation }) {
    // 1. Consume Theme Context
    const { theme } = useContext(ThemeContext);

    // 2. Colors derived from theme
    const backgroundColor = theme.colors.background;
    const textColor = theme.colors.text;
    const primaryColor = theme.colors.primary || "#005BAC";

    // 3. Status Bar Control (Matches theme)
    const isDark = theme.mode === 'dark'; // Assuming your theme has a mode property, or derive from backgroundColor

    useEffect(() => {
        const runSecurityAndAuthChecks = async () => {
            const insecure = await checkSecurityStatus();
            if (insecure) return;

            const user = auth().currentUser;
            if (!user) {
                navigation.replace("login");
                return;
            }

            try {
                const doc = await firestore().collection("users").doc(user.uid).get();
                const role = doc.data()?.role;

                if (role === "admin") navigation.replace("admin");
                else if (role === "superadmin") navigation.replace("superAdmin");
                else if (role === "user") navigation.replace("user");
                else {

                    // Optional: navigation.replace("login");
                }
            } catch (error) {

                navigation.replace("login");
            }
        };

        runSecurityAndAuthChecks();
    }, [navigation]);

    return (
        <View style={[styles.container, { backgroundColor }]}>
            <StatusBar
                barStyle={isDark ? "light-content" : "dark-content"}
                backgroundColor={backgroundColor}
            />

            {/* Content Wrapper for Vertical Centering */}
            <View style={styles.contentWrapper}>

                {/* Logo with shadow */}
                <View style={styles.logoContainer}>
                    <Image
                        source={require("../../assets/logo.png")}
                        style={styles.logo}
                        resizeMode="contain"
                    />
                </View>

                {/* Typography Group */}
                <View style={styles.textContainer}>
                    <Text style={[styles.appName, { color: primaryColor }]}>
                        StarShield
                    </Text>
                    <Text style={[styles.tagLine, { color: textColor }]}>
                        TASK MANAGER
                    </Text>
                </View>
            </View>

            {/* Footer Loading State */}
            <View style={styles.footerContainer}>
                <ActivityIndicator size="large" color={primaryColor} />
                <Text style={[styles.loadingText, { color: textColor }]}>
                    Verifying access...
                </Text>
            </View>

        </View>
    );
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
        padding: 30,
    },
    contentWrapper: {
        flex: 1,
        justifyContent: "center",
        alignItems: "center",
        paddingBottom: 50, // Slight visual offset upwards
    },
    logoContainer: {
        // Modern soft shadow for the logo
        shadowColor: "#000",
        shadowOffset: { width: 0, height: 10 },
        shadowOpacity: 0.1,
        shadowRadius: 20,
        elevation: 10,
        marginBottom: 25,
    },
    logo: {
        width: 130,
        height: 130,
    },
    textContainer: {
        alignItems: 'center',
    },
    appName: {
        fontSize: 30,
        fontFamily: "Poppins-Regular", // Ensure exact font filename match
        includeFontPadding: false, // Android fix for vertical alignment
        marginBottom: 5,
    },
    tagLine: {
        fontSize: 24,
        fontFamily: "Poppins-Medium", // Ensure exact font filename match
        letterSpacing: 3, // Modern "tracked out" look
        textTransform: "uppercase",
        opacity: 0.6,
    },
    footerContainer: {
        alignItems: "center",
        paddingBottom: 20,
    },
    loadingText: {
        marginTop: 15,
        fontSize: 14,
        fontFamily: "Poppins-Regular",
        opacity: 0.5,
    },
});