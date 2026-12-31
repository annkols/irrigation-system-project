import React from 'react';
import { BrowserRouter as Router, Routes, Route } from 'react-router-dom';
import { ToastContainer } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';
import './App.css';
import Start from './pages/Start'; //strona przed logowaniem
import Dashboard from './pages/Dashboard'; //strona po zalogowaniu (wczesniej App.jsx)
import New_experiment from './pages/New_experiment'; //dodawanie nowego eksperymentu
import Experiment_details from './pages/Experiment_details'; //szczegoly eksperymentu
import Experiment_edit from './pages/Experiment_edit'; //edycja eksperymentu
import Profile from './pages/Profile'; //profil uzytkownika
import SavedFrames from './pages/SavedFrames';
import ProtectedRoute from './ProtectedRoute';
import PeopleSearch from './pages/PeopleSearch';
import ExperimentSearch from './pages/ExperimentSearch'; //wyszukiwanie publicznych eksperymwntow
import PersonProfile from './pages/PersonProfile';
import Reports from './pages/Reports'; //raporty PDF z danych eksperymentu
import ResetPassword from './pages/ResetPassword';
import AdminExperimentSchedule from './pages/AdminExperimentSchedule';
import PrivacyPolicy from './pages/PrivacyPolicy';

function App() {
  return (
    <Router>
      <Routes>
        <Route path="/" element={<Start />} />
        <Route path="/privacy-policy" element={<PrivacyPolicy />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route path="/dashboard" element={<ProtectedRoute><Dashboard /></ProtectedRoute>} />
        <Route path="/new-experiment" element={<ProtectedRoute><New_experiment /></ProtectedRoute>} />
        <Route path="/experiment/:id" element={<ProtectedRoute><Experiment_details /></ProtectedRoute>} />
        <Route path="/experiment/:id/edit" element={<ProtectedRoute><Experiment_edit /></ProtectedRoute>} />
        <Route path="/experiment/:id/frames" element={<ProtectedRoute><SavedFrames /></ProtectedRoute>} />
        <Route path="/profile" element={<ProtectedRoute><Profile /></ProtectedRoute>} />
        <Route path="/search-people" element={<ProtectedRoute><PeopleSearch /></ProtectedRoute>} />
        <Route path="/search-experiments" element={<ProtectedRoute><ExperimentSearch /></ProtectedRoute>} />
        <Route path="/person/:id" element={<ProtectedRoute><PersonProfile /></ProtectedRoute>}/>
        <Route path="/reports" element={<ProtectedRoute><Reports /></ProtectedRoute>}/>
        <Route path="/admin/experiments" element={<ProtectedRoute><AdminExperimentSchedule /></ProtectedRoute>}/>
        </Routes>
      <ToastContainer position="top-right" autoClose={3000} />
    </Router>
  );
}

export default App;
