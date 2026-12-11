import React from 'react';import{createRoot}from'react-dom/client';import{AuthProvider}from'./context/AuthContext';import{CareProvider}from'./context/CareContext';import App from './App';import './styles.css';
createRoot(document.getElementById('root')).render(<React.StrictMode><AuthProvider><CareProvider><App/></CareProvider></AuthProvider></React.StrictMode>);
