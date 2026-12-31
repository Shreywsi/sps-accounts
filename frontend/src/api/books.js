import API from "./axios";

export const getBookClasses = () => API.get("/books/classes/");

export const createBookClass = (data) => API.post("/books/classes/", data);

export const deleteBookClass = (id) => API.delete(`/books/classes/${id}/`);

export const updateBookEntry = (id, data) =>
  API.patch(`/books/entries/${id}/`, data);

export const approveBookEntry = (id) =>
  API.post(`/books/entries/${id}/approve/`);

export const rejectBookEntry = (id, reason) =>
  API.post(`/books/entries/${id}/reject/`, { reason });

export const getBookEditRequests = (params = {}) =>
  API.get("/books/edit-requests/", { params });

export const createBookEditRequest = (data) =>
  API.post("/books/edit-requests/", data);

export const approveBookEditRequest = (id, review_note = "") =>
  API.post(`/books/edit-requests/${id}/approve/`, { review_note });

export const rejectBookEditRequest = (id, review_note = "") =>
  API.post(`/books/edit-requests/${id}/reject/`, { review_note });
