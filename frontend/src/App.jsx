
import { useEffect, useState } from 'react'

function App() {
  const [medicines, setMedicines] = useState([])

  useEffect(() => {
    fetch('http://localhost:5000/api/medicines')
      .then(response => response.json())
      .then(data => setMedicines(data))
      .catch(error => console.log(error))
  }, [])

  return (
    <div>
      <h1>Medicine Inventory</h1>

      <table border="1" cellPadding="10">
        <thead>
          <tr>
            <th>Medicine Name</th>
            <th>Category</th>
            <th>Quantity</th>
            <th>Batch Number</th>
            <th>Expiry Date</th>
            <th>Supplier</th>
            <th>Minimum Stock</th>
          </tr>
        </thead>

        <tbody>
          {medicines.map((medicine, index) => (
            <tr key={medicine.id || index}>
              <td>{medicine.medicine_name}</td>
              <td>{medicine.category}</td>
              <td>{medicine.quantity}</td>
              <td>{medicine.batch_number}</td>
              <td>{medicine.expiry_date}</td>
              <td>{medicine.supplier}</td>
              <td>{medicine.minimum_stock}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export default App
