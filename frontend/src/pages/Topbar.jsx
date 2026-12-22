import React, { useState, useEffect, useRef } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import "../App.css";

const API_BASE_URL = import.meta.env.VITE_API_URL;

export default function TopBar({ experimentName, personName }) {

    const { t, i18n } = useTranslation();

    const location = useLocation();

    const [isMenuOpen, setIsMenuOpen] = useState(false);
    const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
    const [isSettingsOpen, setIsSettingsOpen] = useState(false);

    const [theme, setTheme] = useState(localStorage.getItem("theme") || "light");

    const [notifications, setNotifications] = useState([]);

    const [loading, setLoading] = useState(false);
    const [user, setUser] = useState(null);
    const [profilePictureUrl, setProfilePictureUrl] = useState(null);

    const dropdownRef = useRef(null);
    const notificationsRef = useRef(null);
    const settingsRef = useRef(null);

    const navigate = useNavigate();

    const toggleMenu = () => setIsMenuOpen((prev) => !prev);
    const toggleNotifications = () => setIsNotificationsOpen((prev) => !prev);
    const toggleSettings = () => setIsSettingsOpen((prev) => !prev);

    useEffect(() => {
        document.documentElement.setAttribute("data-theme", theme);
        localStorage.setItem("theme", theme);
        }, [theme]);

    useEffect(() => {
        const fetchNotifications = async () => {
            const accessToken = localStorage.getItem("token");
            if (!accessToken || accessToken === "undefined") return;

            try {
                const response = await fetch(`${API_BASE_URL}/notifications/`, {
                    method: "GET",
                    headers: {
                        "Authorization": `Bearer ${accessToken}`,
                        "Content-Type": "application/json",
                    },
                });

                if (response.ok) {
                    const data = await response.json();
                    setNotifications(data);
                }
            } catch (err) {
                console.error("Error fetching notifications:", err);
            }
        };
        fetchNotifications();
        const interval = setInterval(fetchNotifications, 60000);
        return () => clearInterval(interval);
    }, []);

    const handleNotificationClick = async (notification) => {
        const accessToken = localStorage.getItem("token");
        try {
            await fetch(`${API_BASE_URL}/notifications/dismiss/`, {
                method: "POST",
                headers: {
                    "Authorization": `Bearer ${accessToken}`,
                    "Content-Type": "application/json",
                },
                body: JSON.stringify({ notification_id: notification.id }),
            });
        } catch (err) {
            console.error("Error dismissing notification:", err);
        }

        setNotifications((prev) => prev.filter((n) => n.id !== notification.id));

        setIsNotificationsOpen(false);
        if (
            notification.experiment_id &&
            notification.type !== "collaborator_removed"
        ) {
            navigate(`/experiment/${notification.experiment_id}`);
        }
    };

    const setLightMode = () => {setTheme("light");};
        
    const setDarkMode = () => {setTheme("dark");};

    const generateBreadcrumbs = () => {
        const paths = location.pathname.split("/").filter(Boolean);
        const isPersonProfile = paths[0] === "person" && paths.length === 2;
        
        let accumulatedPath = "";
        
        return paths.map((segment, index) => {
            accumulatedPath += `/${segment}`;
            const isLast = index === paths.length - 1;
            
            let formattedName = segment;

            if (index === 0 && segment.toLowerCase() === 'dashboard') {
                return null;
            }

            const isExperimentId = paths[index - 1] === 'experiment';

            if (isPersonProfile && index === 0) {
                return {
                    name: t("navigation.searchPeople"),
                    path: "/search-people",
                    isLast: false,
                };
            }

            if (isPersonProfile && index === 1) {
                return {
                    name: personName || t("profile.userProfile"),
                    path: accumulatedPath,
                    isLast: true,
                };
            }

            const translatedSegments = {
                profile: t("navigation.profile"),
                reports: t("navigation.reports"),
                "search-experiments": t("navigation.searchExperiments"),
                "search-people": t("navigation.searchPeople"),
                "new-experiment": t("navigation.newExperiment"),
                edit: t("editExperiment.edit"),
            };

            if (isExperimentId && experimentName) {
                formattedName = experimentName;
            } else if (segment.toLowerCase() === 'experiment') {
                return null;
            } else {
                formattedName = translatedSegments[segment] || segment
                    .replace(/-/g, " ")
                    .replace(/^./, (str) => str.toUpperCase());
            }

            return {
                name: formattedName,
                path: accumulatedPath,
                isLast,
            };
        }).filter(Boolean);
    };

    const breadcrumbs = generateBreadcrumbs();

    useEffect(() => {
        const fetchUserData = async () => {
            const accessToken = localStorage.getItem("token");
            
            if (!accessToken || accessToken === "undefined") return;

            try {
                const response = await fetch(`${API_BASE_URL}/auth/me/`, {
                    method: "GET",
                    headers: {
                        "Authorization": `Bearer ${accessToken}`,
                        "Content-Type": "application/json",
                    },
                });

                if (response.ok) {
                    const data = await response.json();
                    setUser(data);
                }
            } catch (err) {
                console.error("Error occured while fetching user's data':", err);
            }
        };

        fetchUserData();

        const handleCurrentUserUpdated = (event) => setUser(event.detail);
        window.addEventListener("current-user-updated", handleCurrentUserUpdated);

        return () => {
            window.removeEventListener("current-user-updated", handleCurrentUserUpdated);
        };
    }, []);

    useEffect(() => {
        if (!user?.profile?.profile_picture) {
            setProfilePictureUrl(null);
            return undefined;
        }

        let objectUrl;
        let cancelled = false;

        const fetchProfilePicture = async () => {
            try {
                const response = await fetch(`${API_BASE_URL}/auth/me/avatar/`, {
                    headers: {
                        "Authorization": `Bearer ${localStorage.getItem("token")}`,
                    },
                });
                if (!response.ok) return;

                const blob = await response.blob();
                if (!cancelled) {
                    objectUrl = URL.createObjectURL(blob);
                    setProfilePictureUrl(objectUrl);
                }
            } catch (err) {
                console.error("Error while fetching profile picture:", err);
            }
        };

        fetchProfilePicture();

        return () => {
            cancelled = true;
            if (objectUrl) URL.revokeObjectURL(objectUrl);
        };
    }, [user?.profile?.profile_picture]);

    useEffect(() => {
        const handleClickOutside = (event) => {
            if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
                setIsMenuOpen(false);
            }
            if (notificationsRef.current && !notificationsRef.current.contains(event.target)) {
                setIsNotificationsOpen(false);
            }
            if (settingsRef.current && !settingsRef.current.contains(event.target)) {
                setIsSettingsOpen(false);
            }
        };

        document.addEventListener("mousedown", handleClickOutside);
        return () => {
            document.removeEventListener("mousedown", handleClickOutside);
        };
    }, []);

    const logout = async () => {
    setLoading(true);

    const accessToken = localStorage.getItem("token");
    const refreshToken = localStorage.getItem("refresh");

        try {
            if (accessToken) {
                await fetch(`${API_BASE_URL}/auth/logout/`, {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json",
                        "Authorization": `Bearer ${accessToken}`
                    },
                    body: JSON.stringify({ refresh: refreshToken })
                });
            }
        } catch (err) {
            console.error("Błąd podczas wylogowywania:", err);
        } finally {
            localStorage.removeItem("token");
            localStorage.removeItem("refresh");
            setLoading(false);
            setIsMenuOpen(false);
            navigate("/");
        }
    };


    return (

        <div className="topbar">

            {/* sciezka(breadcrumbs) po lewej */}
            <div className="topbar-breadcrumb">
                <span 
                    className="topbar-breadcrumb-link" 
                    onClick={() => navigate('/dashboard')}
                >
                    {t("navigation.dashboard")}
                </span>
            
                {breadcrumbs.map((crumb) => (
                    <React.Fragment key={crumb.path}>
                        <span className="topbar-breadcrumb-sep">›</span>
                        {crumb.isLast ? (
                            <span className="topbar-breadcrumb-current">{crumb.name}</span>
                        ) : (
                            <span 
                                className="topbar-breadcrumb-link" 
                                onClick={() => navigate(crumb.path)}
                            >
                                {crumb.name}
                            </span>
                        )}
                    </React.Fragment>
                ))}
            </div>

            {/* przyciski po prawej */}
            <div className="topbar-actions">

                {/* powiadomienia */}
                <div className="notifications-wrapper" ref={notificationsRef}>
                    <button 
                        type="button" 
                        className={`topbar-btn ${notifications.length > 0 ? "has-notifications" : ""}`} 
                        onClick={toggleNotifications}
                        aria-label={t("topbar.notifications")}
                    >
                        <span className="material-symbols-outlined">
                            notifications
                        </span>
                        {notifications.length > 0 && (
                            <span className="notification-badge">{notifications.length}</span>
                        )}
                    </button>

                    {isNotificationsOpen && (
                        <div className="notifications-dropdown">
                            {notifications.length === 0 ? (
                                <span className="notifications-empty">{t("topbar.noNotifications")}</span>
                            ) : (
                                notifications.map((notif) => {
                                    const translatedMetric = notif.params?.metric_key 
                                        ? t(`metrics.${notif.params.metric_key}`) 
                                        : "";

                                    return (
                                        <div 
                                            key={notif.id} 
                                            className="notification-item"
                                            onClick={() => handleNotificationClick(notif)}
                                        >
                                            <p className="notification-title">
                                                <strong>{t(`notifications.${notif.type}_title`)}</strong>
                                            </p>
                                            <p className="notification-message">
                                                {t(`notifications.${notif.type}_message`, {
                                                    ...notif.params,
                                                    metric_key: translatedMetric,
                                                    name: notif.params?.name ? notif.params.name.replace(/-/g, " ") : ""
                                                })}
                                            </p>
                                            {notif.created_at && (
                                                <span className="notification-date">
                                                    {new Date(notif.created_at).toLocaleString()}
                                                </span>
                                            )}
                                        </div>
                                    );
                                })
                            )}
                        </div>
                    )}
                </div>

                {/* ustawienia */}
                <div className="settings-wrapper" ref={settingsRef}>
                    <button 
                        type="button" 
                        className="topbar-btn" 
                        onClick={toggleSettings}
                        aria-label={t("topbar.settings")}
                    >
                        <span className="material-symbols-outlined">
                            settings
                        </span>
                    </button>
                    {isSettingsOpen && (
                        <div className="settings-dropdown">
                            {/* jezyk */}
                            <div className="settings-item center-item">
                                <div className="settings-options">
                                    <button
                                        type="button"
                                        className={`lang-btn ${i18n.resolvedLanguage === "en" ? "active" : ""}`}
                                        title={t("topbar.english")}
                                        aria-pressed={i18n.resolvedLanguage === "en"}
                                        onClick={() => i18n.changeLanguage("en")}
                                    >
                                        <img src="https://flagcdn.com/w40/gb.png" alt={t("topbar.englishFlag")} className="flag-icon" />
                                    </button>
                                    <button
                                        type="button"
                                        className={`lang-btn ${i18n.resolvedLanguage === "pl" ? "active" : ""}`}
                                        title={t("topbar.polish")}
                                        aria-pressed={i18n.resolvedLanguage === "pl"}
                                        onClick={() => i18n.changeLanguage("pl")}
                                    >
                                        <img src="https://flagcdn.com/w40/pl.png" alt={t("topbar.polishFlag")} className="flag-icon" />
                                    </button>
                                </div>
                            </div>
                            {/* motyw */}
                            <div className="settings-item center-item">
                                <div className="settings-options">
                                    <button type="button" className={`theme-toggle-btn ${theme === "light" ? "active" : ""}`} title={t("topbar.lightMode")} onClick={setLightMode} aria-pressed={theme === "light"}>
                                        <span className="material-symbols-outlined">
                                            light_mode
                                        </span>
                                    </button>
                                    <button type="button" className={`theme-toggle-btn ${theme === "dark" ? "active" : ""}`} title={t("topbar.darkMode")} onClick={setDarkMode} aria-pressed={theme === "dark"}>
                                        <span className="material-symbols-outlined">
                                            dark_mode
                                        </span>
                                    </button>
                                </div>
                            </div>
                        </div>
                    )}
                </div>

                {/* profil */}
                <div className="profile-wrapper" ref={dropdownRef}>
                    <button 
                        type="button" 
                        className="topbar-btn" 
                        onClick={toggleMenu}
                        aria-label={t("topbar.userProfile")}
                    >
                        <span className="material-symbols-outlined">
                            account_circle
                        </span>
                    </button>

                    {isMenuOpen && (
                        <div className="profile-dropdown">
                            <div className="user-info">

                                <div className="dropdown-avatar-wrapper">
                                    {profilePictureUrl ? (
                                        <img 
                                            src={profilePictureUrl}
                                            alt={t("topbar.profileImage")}
                                            className="dropdown-avatar-img"
                                        />
                                    ) : (
                                        <div className="dropdown-avatar-placeholder">
                                            <span className="material-symbols-outlined">
                                                person
                                            </span>
                                        </div>
                                    )}
                                </div>
                                
                                <span className="user-fullname">
                                    {user 
                                        ? (user.first_name && user.last_name 
                                            ? `${user.first_name} ${user.last_name}` 
                                            : user.username || user.email)
                                        : t("common.loading")}
                                </span>
                                {user?.email && (
                                    <span className="user-email">
                                        {user.email}
                                    </span>
                                )}
                            </div>

                            <button 
                                type="button" 
                                className="my-account-btn"
                                onClick={() => {
                                    setIsMenuOpen(false);
                                    navigate("/profile");
                                }}
                            >
                                {t("topbar.myProfile")}
                            </button>

                            <button 
                                type="button"
                                className="logout-btn" 
                                onClick={logout} 
                                disabled={loading}
                            >
                                {loading ? t("topbar.loggingOut") : t("topbar.logOut")}
                            </button>
                        </div>
                    )}
                </div>

            </div>

        </div>

    );

}
