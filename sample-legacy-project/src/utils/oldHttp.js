import axios from "axios";

export const getApiData = async (endpoint) => {
  const response = await axios.get(`https://api.example.com/${endpoint}`);
  return response.data;
};
