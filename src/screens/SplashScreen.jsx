import React, { useEffect, useContext } from "react";
import { View, StyleSheet, Image } from "react-native";
import { useNavigation } from "@react-navigation/native";

// Update this path to point to your actual ThemeContext file
import { ThemeContext } from "../context/ThemeContext";

export default function SplashScreen() {
    const navigation = useNavigation();

    // 1. Consume your custom Theme Context
    const { theme } = useContext(ThemeContext);

    useEffect(() => {
        const timer = setTimeout(() => {
            navigation.replace("Home");
        }, 2500);

        return () => clearTimeout(timer);
    }, [navigation]);

    return (
        <View
            style={[
                styles.container,
                // 2. Dynamic Background Color based on your theme
                { backgroundColor: theme.colors.background }
            ]}
        >
            <Image
                source={require("../../assets/logo.png")}
                style={styles.logo}
                resizeMode="contain"
            />
        </View>
    );
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
        justifyContent: "center",
        alignItems: "center",
    },
    logo: {
        width: 150,
        height: 150,
    },
});