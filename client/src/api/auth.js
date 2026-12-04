import { call } from './client';
export const login=data=>call('/auth/login',{method:'POST',body:data,auth:false});
export const signup=data=>call('/auth/signup',{method:'POST',body:data,auth:false});
export const me=()=>call('/me');
export const updateMe=data=>call('/me',{method:'PUT',body:data});
export const logout=()=>call('/auth/logout',{method:'POST'});
export const forgotPassword=data=>call('/auth/forgot-password',{method:'POST',body:data,auth:false});
export const resetPassword=data=>call('/auth/reset-password',{method:'POST',body:data,auth:false});
