import { useEffect } from 'react';
import messaging from '@react-native-firebase/messaging';
import notifee from '@notifee/react-native';

export default function usePushNotifications() {
    useEffect(() => {

        messaging().requestPermission();

        const unsubscribeForeground = messaging().onMessage(async remoteMessage => {


            await notifee.displayNotification({
                title: remoteMessage.notification?.title || remoteMessage.data?.title,
                body: remoteMessage.notification?.body || remoteMessage.data?.body,
                android: { channelId: 'default', smallIcon: 'ic_launcher' },
            });
        });

        const unsubscribeBackgroundOpen = messaging().onNotificationOpenedApp(remoteMessage => {


        });

        messaging().getInitialNotification().then(remoteMessage => {
            if (remoteMessage) {


            }
        });

        return () => {
            unsubscribeForeground();
            unsubscribeBackgroundOpen();
        };
    }, []);
}
