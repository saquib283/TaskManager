import React, { useEffect } from 'react';
import { Text, TextInput } from 'react-native';
import { NavigationContainer } from "@react-navigation/native";
import HomeScreen from "./src/screens/HomeScreen";
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import SplashScreen from "./src/screens/SplashScreen";
import LoginScreen from "./src/screens/auth/LoginScreen";
import RegisterScreen from "./src/screens/auth/RegisterScreen";
import PhoneAuthScreen from "./src/screens/auth/PhoneScreen";
import VerificationScreen from "./src/screens/auth/VerificationScreen";
import UserScreen from "./src/screens/user/UserScreen";
import AdminScreen from "./src/screens/admin/AdminScreen";
import SuperAdminScreen from "./src/screens/superAdmin/SuperAdminScreen";
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ThemeProvider, ThemeContext } from './src/context/ThemeContext';
import { MD3DarkTheme, MD3LightTheme, Provider as PaperProvider, configureFonts } from 'react-native-paper';
import usePushNotifications from './src/hooks/usePushNotifications';
import { createDefaultChannel } from "./src/utils/notificationChannel";
import ForgotPasswordScreen from './src/screens/auth/ForgotPassword';

const Stack = createNativeStackNavigator();

const fontConfig = {
  default: {
    regular: {
      fontFamily: 'Poppins',
      fontWeight: '400',
    },
    medium: {
      fontFamily: 'Poppins',
      fontWeight: '500',
    },
    light: {
      fontFamily: 'Poppins',
      fontWeight: '300',
    },
    thin: {
      fontFamily: 'Poppins',
      fontWeight: '200',
    },
  },
};

const createPaperTheme = (baseTheme) => ({
  ...baseTheme,
  roundness: 10,
  fonts: configureFonts({ config: fontConfig }),
});

const lightPaperTheme = createPaperTheme(MD3LightTheme);
const darkPaperTheme = createPaperTheme(MD3DarkTheme);

const AppProviders = ({ children }) => (
  <ThemeProvider>
    <ThemeContext.Consumer>
      {({ theme }) => (
        <PaperProvider theme={theme.dark ? darkPaperTheme : lightPaperTheme}>
          {children}
        </PaperProvider>
      )}
    </ThemeContext.Consumer>
  </ThemeProvider>
);

export default function App() {
  usePushNotifications();
  useEffect(() => {
    createDefaultChannel();
  }, []);



  return (

    <SafeAreaProvider >
      <AppProviders>
        <NavigationContainer>
          <Stack.Navigator initialRouteName="Splash" screenOptions={{ headerShown: false, }} >
            <Stack.Screen name="Splash" component={SplashScreen} />
            <Stack.Screen name="Home" component={HomeScreen} />
            <Stack.Screen name="login" component={LoginScreen} />
            <Stack.Screen name="register" component={RegisterScreen} />
            <Stack.Screen name="phoneAuth" component={PhoneAuthScreen} />
            <Stack.Screen name="verification" component={VerificationScreen} />
            <Stack.Screen name="user" component={UserScreen} />
            <Stack.Screen name="admin" component={AdminScreen} />
            <Stack.Screen name="superAdmin" component={SuperAdminScreen} />
            <Stack.Screen
              name="forgotPassword"
              component={ForgotPasswordScreen}
            />
          </Stack.Navigator>
        </NavigationContainer>
      </AppProviders>
    </SafeAreaProvider>
  );
}
